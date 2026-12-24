import { useEffect, useRef } from 'react';

// Trefoil tube. The fragment shader reflects virtual studio softboxes in ruby glass.
const vs = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec2 aUv;
uniform float t;
uniform vec2 aspect;
varying vec3 N;
varying vec3 P;
varying vec2 uv;
mat2 rot(float x){return mat2(cos(x),sin(x),-sin(x),cos(x));}
vec3 turn(vec3 p){
 p.xy=rot(-0.36+0.13*sin(t*.43))*p.xy;
 p.yz=rot(.48+.32*sin(t*.58))*p.yz;
 p.xz=rot(-.35+.26*cos(t*.71))*p.xz;
 return p;
}
void main(){
 N=turn(aNormal);P=turn(aPos);uv=aUv;
 gl_Position=vec4(P.xy*aspect*.244,-P.z*.12,1.-P.z*.04);
}`;
const fs = `
precision highp float;
varying vec3 P;
varying vec3 N;
varying vec2 uv;
uniform float t;
float line(float x,float w){return exp(-x*x/(w*w));}
void main(){
 vec3 n=normalize(N),v=normalize(vec3(0.,0.,25.)-P),r=reflect(-v,n);
 float edge=1.-abs(dot(v,n)),u=uv.x,a=uv.y;
 float f=sin(u*3.+a*.0+t*.43);
 float waves=sin(3.*a+u*4.+t*.38);
 float shine=r.x*.45+r.y*.8+r.z*.28;
 float stripes=pow(.5+.5*cos(a*92.+3.*u+4.*sin(2.*u)),5.);
 vec3 dark=vec3(.073,.008,.053), cherry=vec3(.91,.016,.217),pink=vec3(1.,.43,.57);
 vec3 c=mix(dark,cherry,clamp(.44+.31*waves+.24*f+.24*r.x,0.,1.));
 c+=cherry*line(shine+.54,.27)+pink*(.16*stripes+.2*edge);
 c+=vec3(.59,.39,.64)*line(shine-.58,.12);
 c+=vec3(1.,.81,.87)*(line(shine-.6,.026)+.56*line(shine-.46,.014));
 c+=pink*line(r.z+.47,.047)*.92+vec3(1.,.65,.31)*line(r.x+.9,.037);
 c+=vec3(.52,.1,.22)*line(waves-.78,.16)+vec3(.8,.55,.93)*line(edge-.77,.09);
 c*=clamp(.8+P.z*.21,.22,1.13);
 c+=pink*pow(edge,4.);
 gl_FragColor=vec4(c,1.);
}`;
type Vec = [number, number, number];
const path = (t: number): Vec => [
  Math.sin(t) + 2 * Math.sin(2 * t),
  Math.cos(t) - 2 * Math.cos(2 * t),
  -1.2 * Math.sin(3 * t),
];
const unit = (v: Vec) => v.map((x) => x / Math.hypot(...v)) as Vec;
function geometry() {
  const data: number[] = [],
    idx: number[] = [];
  const around = 64,
    length = 400;
  for (let i = 0; i <= length; i++) {
    const t = (i * 2 * Math.PI) / length,
      p = path(t),
      next = path(t + 0.0001);
    const [x, y, z] = unit([next[0] - p[0], next[1] - p[1], next[2] - p[2]]);
    const [a, b] = unit([y, -x, 0]);
    for (let j = 0; j <= around; j++) {
      const u = (j * 2 * Math.PI) / around,
        s = Math.sin(u),
        c = Math.cos(u);
      const normal = [c * a - s * z * b, c * b + s * z * a, s * (x * b - y * a)];
      data.push(...p.map((v, k) => v + 0.715 * normal[k]), ...normal, t, u);
      if (i < length && j < around) {
        const k = i * (around + 1) + j,
          l = k + around + 1;
        idx.push(k, l, k + 1, l, l + 1, k + 1);
      }
    }
  }
  return { data: new Float32Array(data), idx: new Uint16Array(idx) };
}
export default function Sculpture() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) return;
    const program = gl.createProgram()!;
    const shaders = [vs, fs].map((code, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    shaders.forEach((s) => gl.deleteShader(s));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    const { data, idx } = geometry();
    const vbo = gl.createBuffer(),
      ibo = gl.createBuffer();
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    ['aPos', 'aNormal', 'aUv'].forEach((key, i) => {
      const x = gl.getAttribLocation(program, key);
      if (x >= 0) {
        gl.enableVertexAttribArray(x);
        gl.vertexAttribPointer(x, i === 2 ? 2 : 3, gl.FLOAT, false, 32, i * 12);
      }
    });
    const time = gl.getUniformLocation(program, 't'),
      aspect = gl.getUniformLocation(program, 'aspect');
    const quiet = matchMedia('(prefers-reduced-motion: reduce)');
    let last = 0,
      id = 0,
      elapsed = 0,
      visible = false;
    function frame(ms: number) {
      if (!gl || !visible || document.hidden || gl.isContextLost()) return;
      if (ms - last >= 30 || !last) {
        if (!quiet.matches && last) elapsed += Math.min(60, ms - last) * 0.001;
        last = ms;
        gl.uniform1f(time, elapsed);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
        canvas.classList.add('painted');
      }
      if (!quiet.matches) id = requestAnimationFrame(frame);
    }
    function restart() {
      cancelAnimationFrame(id);
      last = 0;
      id = requestAnimationFrame(frame);
    }
    const resize = new ResizeObserver(() => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio, 1.5, 940 / Math.max(w, h));
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(aspect, Math.min(w, h) / w, Math.min(w, h) / h);
      restart();
    });
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      restart();
    });
    const lost = () => canvas.classList.remove('painted');
    resize.observe(canvas);
    watch.observe(canvas);
    document.addEventListener('visibilitychange', restart);
    quiet.addEventListener('change', restart);
    canvas.addEventListener('webglcontextlost', lost);
    return () => {
      resize.disconnect();
      watch.disconnect();
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange', restart);
      quiet.removeEventListener('change', restart);
      canvas.removeEventListener('webglcontextlost', lost);
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.deleteProgram(program);
    };
  }, []);
  return (
    <div className="glass-art" aria-hidden>
      <canvas ref={ref} />
      <div className="ribbons">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
