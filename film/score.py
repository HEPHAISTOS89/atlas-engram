"""Evidence. An original score for ATLAS. No samples, external synths or audio services."""
from pathlib import Path
from scipy import signal
import numpy as np
import wave
from functools import lru_cache
R = 48000
programs = {"atlas": (96,40,45,[
    [0,7,14,21,28],[4,11,19,26,30],[7,14,18,23,28],[2,9,16,19,26],
    [-3,4,12,16,23],[4,11,19,26,30],[2,9,16,19,26],[2,9,16,21,26]])}
def envelope(t,a,dec,rel):
 return (1-np.exp(-t/a))*np.exp(-t/dec)*np.minimum(1,(t[-1]-t)/rel)
def sin(cycles):return np.sin(2*np.pi*cycles)
@lru_cache(maxsize=320)
def instrument(n,name,d):
 t=np.arange(int(R*d))/R
 f=440*2**((n-69)/12)
 q=f*t
 if name=='bed':
  return ((sin(q*1.0018+.022*sin(.42*t))+sin(q*.9987-.018*sin(.47*t)))*.45 + .17*sin(2*q+0.13*sin(.51*t))+.085*sin(3.004*q))*envelope(t,.32,5,1.1)
 if name=='keys':
  return (sin(q+.04*sin(q*2.001))+.42*sin(q*2.0006)*np.exp(-3*t)+.16*sin(3.003*q)*np.exp(-4*t)+.085*sin(q*4.002)*np.exp(-10*t)+.12*sin(q*.996))*envelope(t,.005,.63,.21)
 if name=='pizz':
  return (sin(q+.28*np.exp(-19*t)*sin(3*q))+.23*sin(q*4.01)*np.exp(-24*t)+.08*sin(q*6.91)*np.exp(-31*t))*envelope(t,.002,.138,.06)
 if name=='sub':
  return (sin(q)+.21*sin(q*2)+.095*sin(q*3)*np.exp(-2*t))*envelope(t,.022,1.05,min(.16,.22*d))
 if name=='shard':
  return (sin(q+.68*sin(q*1.999)*np.exp(-9*t))+.23*sin(q*1.002)+.20*sin(q*3.005)*np.exp(-6*t))*envelope(t,.003,.42,.2)
 if name=='kick':
  return sin(48*t+2.35*(1-np.exp(-39*t)))*envelope(t,.001,.088,.022)
 if name=='click':
  return (sin(q)+.35*sin(q*2.62))*envelope(t,.0005,.007,.009)
def noise(rng,length,low,high):
 n=signal.sosfilt(signal.butter(2,[low,high],'bandpass',fs=R,output='sos'),rng.normal(size=int(R*length)))
 return n/(n.std()+1e-8)
def render(title):
 bpm,bars,key,progression=programs[title];B=60/bpm;bar=B*4;N=int(bars*bar*R);out=np.zeros((N,2))
 rng=np.random.default_rng(key)
 def add(t,val,level,pan=0):
  k=int(t*R)
  if k>=N:return
  g=np.sqrt([1-pan,1+pan])
  out[k:k+len(val)]+= (val[:N-k]*level)[:,None]*g
 def note(t,n,name,d,level,p=0):
  add(t,instrument(n,name,round(d,4)),level,p)
 def swirl(t,amp):
  l=.96
  u=np.linspace(-1,1,int(l*R))
  w=noise(rng,l,230,4300)*np.exp(-10*(u+.01)**2)
  add(t-l*.46,w,amp,-.62)
  add(t-l*.46+.023,w,amp,.57)
  note(t,74,'click',.05,.08);note(t+.055,81,'click',.05,.045,.15)
 for i in range(bars):
  t=i*bar;last=i>=bars-2
  chord=progression[i%8] if not last else progression[0]
  notes=[k+key for k in chord]
  wet=(i%8 in [0,4] or i==bars-2)
  if i<bars-1:
   for j,v in enumerate(notes[1:]):
    note(t+j*.018,v,'bed',bar+1.24,.079*(1.15 if wet else 1),[-.44,.6,-.67,.28][j])
   note(t+.012,notes[0],'sub',bar*.90,.155)

  # Three linked motifs: theme, racing through the archive, disappearing evidence.
  if i in [2,6,10,15,18,21,23,27,30,34,36,39]: swirl(t,.028)
  if last:
   if i==bars-2:
    for j,v in enumerate(notes[1:]):note(t+.095*j,v,'keys',bar*1.66,.149,j*.18-.26)
   continue
  if i in [24,25,26,27]:
   j=i-24
   note(t,notes[4-j],'keys',2.5,.16,.3-.17*j)
   if j>0:note(t+.05,notes[4-j]+12,'click',.08,.18)
   continue
  if i in range(6,15) or 28<=i<34:
   pattern=[(j/2,v) for j,v in enumerate([1,2,3,2,4,3,2,1])]
  elif i in range(16,21) or 34<=i<=36:
   pattern=[(0.5,1),(1.25,3),(1.75,2),(2.5,4),(3.5,3)] if i%2==0 else [(.25,3),(.75,2),(1.5,1),(2.25,2),(3.25,3)]
  else:pattern=[(.04,1),(.77,2),(1.51,4),(2.53,3)] if i%2==0 else [(.015,2),(1.51,3),(2.26,2),(3.02,1)]
  for j,(delta,idx) in enumerate(pattern):
   v=.103*(1 if i>=2 else .54)*rng.uniform(.8,1.18)
   note(t+B*delta,notes[idx],{4:'keys',8:'shard',5:'pizz'}[len(pattern)],1.22,v,[-.28,.42,-.41,.28][j%4])
  if i%4 in (0,2) or 8<i<15:
   seq=[[4,3,2],[3,2,3],[3,4,3],[2,3,2]][(i//2)%4]
   for j,idx in enumerate(seq):
    note(t+B*([.03,1.48,2.5][j]),notes[idx]+(12 if j==2 and i%4==0 else 0),'keys',2.15,[.112,.09,.08][j],.16-j*.14)
  if 2<=i<36 and i%8!=7:
   for beat in ([0,2] if i<30 else [0,1.5,2.75]):note(t+B*beat,0,'kick',.52,.17)
   for j in range(8):
    z=noise(rng,.088,4500,12800)*np.exp(-np.arange(int(R*.088))/470)
    add(t+B*(.5*j+.013),z,.016 if j%2 else .006,-.4 if j%2 else .42)
 # Warm stereo tap tape + diffuse decaying room tail, only on mids and upper partials.
 dry=out.copy()
 for c in range(2):
  s=signal.sosfilt(signal.butter(2,220,'highpass',fs=R,output='sos'),dry[:,1-c])
  for t,a in [(B*(.75+c*.25),.136),(B*(1.5+c*.25),.079),(B*2.25,.042)]:
   d=round(t*R);out[d:,c]+=s[:-d]*a
  rt=np.arange(int(R*1.73))/R
  ir=noise(rng,1.73,270,7450)*np.exp(-rt*4)*np.minimum(rt*27,1)
  out[:,c]+=signal.oaconvolve(s,ir/np.linalg.norm(ir))[:N]*.21
 out=signal.sosfilt(signal.butter(2,29,'high',fs=R,output='sos'),out,axis=0)
 fade=np.linspace(0,1,int(1.3*R))
 out[-len(fade):]*=np.cos(fade[:,None]*np.pi/2)**2
 out=np.tanh(out*1.46)
 print(title,round(N/R,3),'seconds | peak dBFS',20*np.log10(abs(out).max()),'rms',20*np.log10(np.mean(out**2)**.5),flush=True)
 with wave.open('work/screen/'+title+'/score.wav','wb') as file:
  file.setparams((2,2,R,0,'NONE','not compressed'))
  file.writeframes((out*31400).astype('<i2').tobytes())

Path('work/screen/atlas').mkdir(parents=True,exist_ok=True)
render('atlas')
