import {
  BufferGeometry,
  Float32BufferAttribute,
  DoubleSide,
  Mesh,
  Group,
  ShaderMaterial,
  MeshBasicMaterial,
  LineSegments,
  LineBasicMaterial,
} from 'three'
import type { Frame } from './arrangement.ts'

// The transparent surfaces explain node type only. They do not participate
// in picking or depth occlusion and are not part of the dependency graph.
export function shelves({ shelves }: Frame) {
  const root = new Group()
  for (const [i, { corners }] of (shelves ?? []).entries()) {
    const v = corners.flatMap((c) => [c.x, c.y, c.z])
    const attribute = new Float32BufferAttribute(v, 3)
    const surface = new BufferGeometry()
    surface.setAttribute('position', attribute)
    surface.setIndex([0, 1, 2, 0, 2, 3])
    surface.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
    const sheet = new Mesh(
      surface,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { level: { value: i } },
        vertexShader: `
        varying vec2 pos;
        void main(){pos=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
      `,
        fragmentShader: `
        varying vec2 pos; uniform float level;
        void main(){
          vec2 edge=min(pos,1.-pos)/max(fwidth(pos),vec2(.000001));
          vec2 p=pos*vec2(20.,10.);
          vec2 delta=(fract(p+.5)-.5)/max(fwidth(p),vec2(.000001));
          float dotGrid=1.-smoothstep(.08,.90,length(delta));
          float rim=1.-smoothstep(.25,2.1,min(edge.x,edge.y));
          float across=pos.x-.24*pos.y;
          float shine=smoothstep(-.24,.83,across);
          float reflection=(1.-smoothstep(0.,.10,abs(across-.57)))*.36
                         +(1.-smoothstep(0.,.013,abs(across-.70)))*.22;
          float corner=step(min(edge.x,edge.y),.9)*step(max(edge.x,edge.y),9.);
          vec3 mat=mix(vec3(.006,.086,.062),vec3(.36,.61,.53),shine*.8);
          mat=mix(mat,vec3(1.,1.,.93),reflection);
          mat=mix(mat,vec3(.92,1.,.98),rim*step(.5,pos.y)*.84);
          float under=clamp((pos.y-.84)*7.,0.,1.);
          float alpha=.152+level*.012+rim*.37+corner*.57+dotGrid*.21+.09*under+.29*reflection;
          gl_FragColor=vec4(mix(mat,vec3(.018,.135,.11),max(dotGrid,corner)),alpha);
          #include <colorspace_fragment>
        }
      `,
      }),
    )
    sheet.renderOrder = -10 + i
    root.add(sheet)
    // A thin, darker cut edge on each glass sheet. No extra graph edges.
    const faces = new BufferGeometry()
    const sides: number[] = []
    for (let j = 0; j < 4; j++) {
      const a = corners[j],
        b = corners[(j + 1) % 4]
      const d = 4.2
      sides.push(
        a.x,
        a.y,
        a.z,
        a.x,
        a.y - d,
        a.z,
        b.x,
        b.y - d,
        b.z,
        a.x,
        a.y,
        a.z,
        b.x,
        b.y - d,
        b.z,
        b.x,
        b.y,
        b.z,
      )
    }
    faces.setAttribute('position', new Float32BufferAttribute(sides, 3))
    const edge = new Mesh(
      faces,
      new MeshBasicMaterial({
        color: 0x39695d,
        opacity: 0.31,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    )
    edge.renderOrder = -11 + i
    root.add(edge)
    const border = new BufferGeometry()
    border.setAttribute('position', attribute)
    border.setIndex([0, 1, 1, 2, 2, 3, 3, 0])
    root.add(
      new LineSegments(
        border,
        new LineBasicMaterial({ color: 0x28594e, opacity: 0.53, transparent: true, depthWrite: false }),
      ),
    )
  }
  return root
}
