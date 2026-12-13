"""Tracefold, 'Paper current'. Original 120 bpm score and foley synthesized
from discrete oscillators, filtered noise and short resonators. No samples."""
from pathlib import Path
import numpy as np
import scipy.signal as s
from scipy.io import wavfile

out=Path('work/launch')
sr=48000
N=56*sr
rng=np.random.default_rng(9413)
pi2=np.pi*2
tape=np.zeros((N,2))
room=tape.copy()
time=np.arange(N)/sr

def hz(m):return 440*2**((m-69)/12)
def T(n):return np.arange(round(n*sr))/sr
def fade(t,attack,release):
    return np.minimum(1,t/attack)**1.5*np.clip((t[-1]-t)/release,0,1)**1.6
def filt(data,cut,what='lowpass',n=2):
    return s.sosfilt(s.butter(n,cut,btype=what,fs=sr,output='sos'),data)
def noise(t,band):
    z=filt(rng.normal(size=len(t)),band,'bandpass')
    return z/(z.std()+1e-9)
def put(at,x,gain=1,pan=0,send=.08,side=False):
    start=int(round(at*sr))
    if not 0<=start<N:return
    end=min(start+len(x),N)
    y=x[:end-start]*gain
    if side:
        pos=time[start:end]%0.5
        y=y*(1-.27*np.exp(-pos*18))
    for ch,g in enumerate((np.cos((1+pan)*np.pi/4),np.sin((1+pan)*np.pi/4))):
        tape[start:end,ch]+=g*y
        room[start:end,ch]+=g*send*y
def key(at,m,vel,hold=.9,pan=0,soft=False):
    t=T(hold);f=hz(m)
    a=pi2*f*t
    y=np.zeros_like(t)
    for j,(ratio,level) in enumerate(((1,1),(2,.38),(3,.12),(4,.038),(5,.018),(6.81,.019))):
        b=ratio*a*(1+.00021*j**2)
        y+=level*(np.sin(b+.44*np.exp(-32*t)*np.cos(a*2))+.38*np.sin(b*1.0012))*np.exp(-t*(2.25+1.55*j)/hold)
    y+=.045*noise(t,(700,3500))*np.exp(-125*t)
    if soft:y=filt(y,1450)
    put(at,y*fade(t,.004 if not soft else .015,hold*.22),vel,pan,.28,True)
def glass(at,m,vel,pan=0,d=1.75):
    t=T(d);f=hz(m)
    y=sum(a*np.sin(pi2*f*r*t)*np.exp(-t*b) for a,r,b in [(1,1,2),(.27,2.005,5.3),(.084,3.001,10),(.037,4.91,19)])
    put(at,y*fade(t,.009,.22),vel,pan,.44)
def bed(at,chord,vol,l):
    t=T(l)
    for i,m in enumerate(chord):
        f=hz(m);v=vol*rng.uniform(.85,1)
        a=pi2*t*f+.05*np.sin(pi2*t*4.7+i)
        y=np.zeros_like(a)
        for h in range(1,8):
            y+=np.sin(h*a+rng.uniform(-.1,.1))*np.exp(-.39*(h-1))/h
        put(at,y*fade(t,.42,.65),v,-.49 if i%2 else .49,.38,True)
        put(at,np.sin(a*1.003)*fade(t,.39,.77),v*.71,.63 if i%2 else -.63,.36,True)
def low(at,m,d,v):
    t=T(d);a=pi2*(hz(m)*t+.044*(1-np.exp(-t*44)))
    y=(np.sin(a)+.17*np.sin(2*a)+.1*np.sin(3*a))*fade(t,.018,.13)
    put(at,y,v,0,.018,True)
def beat(at,v):
    t=T(.37);a=pi2*(51*t+2.05*(1-np.exp(-t*46)))
    x=np.sin(a)*np.exp(-t*10)+.095*noise(t,(670,1900))*np.exp(-t*160)
    put(at,x*fade(t,.002,.084),v,0,.009)
def rim(at,v,pan=0):
    t=T(.14);y=noise(t,(900,5300))*np.exp(-t*45)
    z=sum(np.sin(pi2*f*t)*np.exp(-t*51) for f in (443,590,1370))
    put(at,(y+.32*z)*fade(t,.0012,.05),v,pan,.19)
def flick(at,v,pan=0,long=False):
    t=T(.15 if long else .069)
    y=noise(t,(5100,11800))*np.exp(-t*(32 if long else 85))
    put(at,y*fade(t,.001,.024),v,pan,.07)
def air(end,l,v,pan=0):
    t=T(l);x=t/l
    y=noise(t,(310,2300))*.67+noise(t,(2900,6600))*.19
    y*=x**2.7*fade(t,.02,.062)
    put(end-l,y,v,pan,.21)
def paper(at,v,pan=0):
    t=T(.17)
    y=noise(t,(710,5250))*np.exp(-t*33)
    put(at,y*fade(t,.002,.048),v,pan,.045)
    for j in range(3):
        a=pi2*(820+j*378)*t
        put(at+.018*j,np.sin(a)*np.exp(-t*93)*fade(t,.001,.06),v*.57,pan,.12)
def bloom(at,v):
    t=T(1.38);y=np.sin(pi2*(41.2*t+.87*(1-np.exp(-t*14))))*np.exp(-3.5*t)
    put(at,y*fade(t,.014,.4),v,0,.04)
# Four related harmonic colours. E minor, Cmaj9, G6, suspended D.
voicings=[(40,[52,59,62,67,71],[76,79,83,86]),
          (36,[48,55,64,67,74],[76,79,83,86]),
          (31,[50,55,59,64,69],[74,79,83,88]),
          (38,[50,57,62,64,69],[74,78,81,88]),
          (33,[52,57,60,64,67],[72,76,79,83])]
# A first plucked question; the first downbeat arrives with the wordmark.
for m,at,v in [(76,0,.12),(83,.375,.068),(79,.75,.073),(71,1.25,.047),(74,2,.067),(69,2.75,.055),(71,3.5,.05)]:
    glass(at,m,v,-.12 if at%1 else .14)
bloom(.018,.25);beat(.02,.27);bed(.015,voicings[0][1],.018,2.52)
air(2.06,.5,.088,-.2);paper(2,.08)
for i in range(5):paper(.1+i*.068,.042,-.48+i*.2)
progression=[1,2,0,3,1,2,0,3,4,1,2,3,0,1,2,4,0,3,1,2,0,3,1,3,2]
for b,k in enumerate(progression):
    at=4+b*2
    bass,chord,mel=voicings[k]
    if at==34:
        bed(at,[52,59,62],.009,1.95)
        continue
    quiet=at in [32,36,38,40]
    late=at>=42
    active=at in [4,6,12,14,16,18,20,22,24,26,28,30,42,44,46,48,50]
    if at==52:break
    ending=at==32
    dur=1.08 if ending else 2.45
    bed(at,chord,.022 if quiet else (.036 if late else .028),dur)
    if not quiet:
        low(at,bass,.96,.26)
        low(at+1.11,bass, .36,.176)
        low(at+1.625,bass+7,.34,.128)
    elif ending:low(at,bass,.84,.21)
    else:low(at,bass,1.82,.145)
    for j,n in enumerate(chord[1:]):
        key(at+.031*j,n,.061 if not quiet else .029,1.82 if not ending else .72,.14*(j-1.6),True)
    arp=[0,1,2,1,3,2,0,1] if b%2==0 else [2,0,1,0,2,1,0,1]
    if active:
        for j,ix in enumerate(arp):
            if j in (3,7) and (b%4!=3 or late):continue
            key(at+j*.25+.004*(j%2),mel[ix]-12,.064 if j%2==0 else .042,.48,.35*np.sin(1.4*j+at))
        for j in range(4):
            if j==3 and b in [1,3,5,8,10,13,23]:continue
            if j%2==0 or late or 20<=at<32: beat(at+j*.50,.345 if j==0 else .232)
            if j%2:rim(at+j*.5+.007,.071,(-1)**j*.09)
            flick(at+.25+j*.5,.027,j*.17-.23,j==3)
            if 20<=at<=30 or late:
                flick(at+.381+j*.5,.014,.36)
        if b%4==1:rim(at+1.875,.046,-.38)
    else:
        for j in ([0,2] if not ending else [0]):
            key(at+j*.5,mel[j]-12,.062,.87,-.15 if j else .16)
        beat(at,.225 if not quiet else .125)
    if at in [4,8,16,20,24,28,42,46,50]:
        for j,m in enumerate([mel[0],mel[2],mel[1]]):
            glass(at+[.02,.764,1.256][j],m,[.071,.042,.058][j],[-.08,.24,-.24][j],1.66)
    elif at in [6,14,22,26,30,44,48]:
        for j,m in enumerate([mel[0],mel[3],mel[2]]):
            key(at+[.253,1.01,1.52][j],m,[.053,.041,.038][j],1.09,.13*j)
# Suspended bridge: a physical break, then the question resolves.
for at in (4,8,12,16.93,21,30,33,36,39,42,46,52):
    air(at+.04,.54 if at not in (4,21,42,52) else 1.15,.081 if at in (4,21,33,42,52) else .052, -.28 if at%4 else .26)
for at in (4,17,21,33,39,42,46,52):bloom(at,.24)
for i,at in enumerate([11.75,12.25,13.25,14.25,15.25,16.25,20.75,22.65,24.45,26.25,28.05,30,35,38.75,42,49.98]):
    paper(at,.07 if 20<at<31 else .043,.25*(-1)**i)
for j in range(6):rim(33.25+.066*j,.094*(.80**j),-.3+.12*j)
glass(34,71,.052,-.32,1.4)
glass(35,67,.044,.34,1.48)
glass(39,71,.051,-.06,1.72)
glass(40,69,.034,.06,1.60)
for j,m in enumerate([43,50,55,59,62,69,74,79]):
    key(52+.044*j,m,.077 if j<5 else .05,3.3,.10*(j-3),True)
glass(52.04,76,.062,-.17,2.64)
glass(52.77,83,.045,.17,1.88)
glass(53.25,79,.065,.04,2.46)
bed(52,[50,55,59,62,67],.034,3.83)
low(52,31,2.94,.204)
# A deterministic stereo room with a long, dark tail and short first reflections.
for ch in range(2):
    t=T(2.35)
    ir=filt(rng.normal(size=len(t)),[270,6000],'bandpass')*np.exp(-3.1*t)*fade(t,.092,.18)
    ir/=np.sqrt((ir**2).sum())
    for d,v in [(0.032,.24),(.057,.2),(.119,.15),(.274,.097)]:
        ir[int((d+.01*ch)*sr)]+=v
    tape[:,ch]+=s.oaconvolve(room[:,ch],ir,mode='full')[:N]
    tape[:,ch]=filt(tape[:,ch],29,'highpass')
tape*=fade(time,.006,1.35)[:,None]
tape=.91*np.tanh(tape*1.7)
wavfile.write(out/'score.wav',sr,(tape*32766).astype('int16'))
print('rendered',tape.shape,'peak',np.max(abs(tape)),'stereo correlation',np.corrcoef(tape.T)[0,1])
