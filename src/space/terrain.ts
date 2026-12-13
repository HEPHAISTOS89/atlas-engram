import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderMaterial,
  DoubleSide,
  Vector3,
  Color,
} from 'three'
import { span, depth, landscape, project } from './relief.ts'
import type { Frame } from './arrangement.ts'

// Real contours, evaluated on the interpolated height, so the strokes keep
// their line weight when the surface is tilted. No bitmaps or animation loop.
export function terrain({ pins, radius }: Frame) {
  const group = new Group()
  if (!pins?.length) return group
  const height = landscape(pins)
  const position: number[] = [],
    index: number[] = [],
    local: number[] = [],
    shade: number[] = []
  const cols = 208,
    rows = 134
  function add(x: number, y: number, z: number) {
    const p = project(x, y, z)
    position.push(p.x * radius, p.y * radius, p.z * radius)
    local.push(x, y, z)
    // Integrate the horizon in four directions. Static per surface; no
    // per-frame screen-space occlusion or camera-dependent sampling.
    shade.push(1)
  }
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const x = span * ((2 * i) / cols - 1),
        z = depth * ((2 * j) / rows - 1)
      add(x, height(x, z), z)
      if (i < cols && j < rows) {
        const a = j * (cols + 1) + i,
          b = a + cols + 1
        index.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
  }
  // Stacked edges of the section, clean hard corners, a closed underside.
  const rim = [
    [span, -depth],
    [span, depth],
    [-span, depth],
    [-span, -depth],
  ]
  for (let k = 0; k < 4; k++) {
    const [x, z] = rim[k],
      [xx, zz] = rim[(k + 1) % 4],
      a = local.length / 3
    add(x, 0, z)
    add(xx, 0, zz)
    add(x, -0.068, z)
    add(xx, -0.068, zz)
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const bottom = local.length / 3
  for (const [x, z] of rim) add(x, -0.068, z)
  index.push(bottom, bottom + 2, bottom + 1, bottom, bottom + 3, bottom + 2)
  // Bake soft contact and cast shadows into the grid in chart space.
  const step = cols + 1
  for (let y = 0; y <= rows; y++)
    for (let x = 0; x <= cols; x++) {
      const k = y * step + x
      const h = local[k * 3 + 1]
      let obscured = 0
      for (const [dx, dy, power] of [
        [-1, 0, 0.52],
        [0, -1, 0.14],
        [1, 0, 0.12],
        [0, 1, 0.22],
      ]) {
        let steep = 0
        for (let d = 3; d <= 49; d += 5) {
          const xx = x + dx * d,
            yy = y + dy * d
          if (xx < 0 || xx > cols || yy < 0 || yy > rows) break
          steep = Math.max(steep, (local[3 * (yy * step + xx) + 1] - h) / (0.014 * d))
        }
        obscured += power * Math.min(0.84, steep * 0.31)
      }
      shade[k] = 1 - 0.83 * obscured
    }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(position, 3))
  geo.setAttribute('chart', new Float32BufferAttribute(local, 3))
  geo.setAttribute('shade', new Float32BufferAttribute(shade, 1))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      pigment: { value: new Color('#063f36') },
      chalk: { value: new Color('#eef5ef') },
      sun: { value: new Vector3(-0.54, 0.79, 0.45).normalize() },
    },
    vertexShader: `
    attribute vec3 chart; attribute float shade;
    varying vec3 xyz; varying float shadeV;
    varying vec3 n;
    void main(){
      n=normalMatrix*normal;
      xyz=chart;shadeV=shade;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    varying vec3 xyz; varying float shadeV;
    varying vec3 n;
    uniform vec3 sun;
    uniform vec3 pigment;
    uniform vec3 chalk;
    float stroke(float t,float width){
      float d=abs(fract(t+.5)-.5);
      float w=max(.00001,fwidth(t));
      return (1.-smoothstep(.02,width,d/w))*(1.-smoothstep(.45,.94,w));
    }
    void main() {
      float h=xyz.y;
      vec3 norm=normalize(n);
      float facing=clamp(dot(norm,sun),0.,1.);
      float band=stroke(h*35.+.20,1.17);
      float major=stroke(h*7.+.04,1.65);
      float boundary=max(smoothstep(1.422,1.43,abs(xyz.x)),smoothstep(.912,.92,abs(xyz.z)));
      float high=smoothstep(.04,.86,h);
      vec3 talc=mix(vec3(.945,.971,.941),vec3(.032,.33,.247),high);
      float light=(.29+.80*facing+.07*norm.x)*shadeV;
      vec3 col=talc*light;
      float gloss=pow(max(0.,dot(norm,normalize(vec3(-.36,.49,.80)))),19.);
      col+=gloss*.093;
      col=mix(col,mix(pigment*.42,chalk,high*.86),clamp(band*.54+major*.66,0.,1.));
      col=mix(col,pigment,boundary*.56);
      if(h<-.00001) {
        col=mix(pigment*.45,chalk,.18+.21*stroke(-h*48.,.85)+.15*facing);
        if(h<-.06799) col=pigment;
      }
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
    }`,
  })
  group.add(new Mesh(geo, mat))
  return group
}
