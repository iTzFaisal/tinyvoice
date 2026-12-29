import{shader as q,color as e,fallbackCSS as M}from"../fx.js";const _={ribWidth:{default:28,min:10,max:80,step:1},angle:{default:0,min:-45,max:45,step:1},distortion:{default:.5,min:0,max:1,step:.01},highlight:{default:.15,min:0,max:1,step:.01},shadow:{default:.16,min:0,max:1,step:.01},background:{default:0,min:0,max:1,step:1},blur:{default:.1,min:0,max:1,step:.01},speed:{default:.03,min:0,max:.3,step:.005},clear:{default:0,min:0,max:.6,step:.01},calm:{default:.4,min:0,max:1,step:.01},calmX:{default:.25,min:0,max:1,step:.01},calmY:{default:.7,min:0,max:1,step:.01}},W=`
float sq(float x) { return x * x; }

float shape(vec2 p, vec3 c, float r, float firm) {
  float d = length((p - c.xy) * vec2(1.0, c.z)) / r;
  return 1.0 - smoothstep(firm, 1.0, d);
}
vec3 moveShape(vec4 b, float t) {
  return vec3(b.xy + 0.16 * vec2(sin(t + b.w), cos(t * 0.8 + b.w * 1.7)), 1.0 + 0.12 * sin(t * 0.6 + b.w));
}

vec3 field(vec2 q, vec3 c0, vec3 c1, vec3 c2) {
  float s = dot(q - u_calmP, u_dir) / u_span;
  vec3 col = mix(u_kNear, u_kFar, smoothstep(-0.05, 0.9, s));
  float bold = step(0.5, u_background);
  col = mix(col, u_k0, shape(q, c0, u_b0.z, mix(u_firm0, 0.86, bold)));
  col = mix(col, u_k1, shape(q, c1, u_b1.z, 0.55) * (1.0 - bold * 0.4) * 0.92);
  col = mix(col, u_k2, shape(q, c2, u_b2.z, 0.35) * (1.0 - bold) * 0.85);
  return col;
}

void main() {
  vec2 css = gl_FragCoord.xy / u_dpr;                   // CSS px, y up
  vec2 res = u_res / u_dpr;
  vec2 uv = fx_uv();
  float t = u_time * u_speed * 1.6 + u_seed * 0.21;
  float a = radians(u_angle);
  vec2 across = vec2(cos(a), -sin(a));                  // perpendicular to the ribs
  float x = dot(css, across);
  float W = max(4.0, u_ribWidth);
  float u = fract(x / W);
  float cu = u - 0.5;

  float edgeX = u_calmX < 0.5 ? res.x * u_clear : res.x * (1.0 - u_clear);
  float sideD = u_calmX < 0.5 ? css.x - edgeX : edgeX - css.x;   // > 0 inside the glass
  float glass = u_clear > 0.001 ? smoothstep(-0.5, 0.5, sideD) : 1.0;

  float slope = cu / sqrt(0.3 - cu * cu);
  float bend = -u_distortion * 4.2 * slope * W * glass;
  vec2 sp = css + across * bend;
  vec2 p = (sp - 0.5 * res) / res.y;
  p += 0.08 * vec2(fx_noise(p * 1.3 + vec2(t * 0.6, 0.0)), fx_noise(p * 1.3 + vec2(4.1, -t * 0.5)));
  vec3 c0 = moveShape(u_b0, t), c1 = moveShape(u_b1, t * 1.1), c2 = moveShape(u_b2, t * 0.9);
  vec3 col;
  if (u_blur > 0.001) {
    vec2 o = across * (u_blur * W * 0.6) / res.y;
    col = 0.5 * (field(p + o, c0, c1, c2) + field(p - o, c0, c1, c2));
  } else col = field(p, c0, c1, c2);

  float m = fx_calm(uv, vec2(u_calmX, u_calmY), 0.4 + 0.45 * u_calm) * u_calm;
  col = mix(col, u_kNear, m * 0.85);

  float roll = -slope * 0.5;
  float hl = exp(-sq((u - 0.16) / 0.055)) + 0.35 * exp(-sq((u - 0.05) / 0.03));
  float seam = exp(-sq((1.0 - u) / 0.075)) + exp(-sq(u / 0.04)) * 0.5;
  float calmRib = 1.0 - 0.6 * m;
  float lightAmt = (roll * 0.018 * (0.4 + u_highlight) + hl * u_highlight * 0.3) * glass * calmRib;
  float shadowAmt = (seam * u_shadow * 0.15 + max(0.0, -roll) * u_shadow * 0.03) * glass * calmRib;
  col.x += lightAmt * u_lightK - shadowAmt;
  col.yz *= 1.0 - 0.25 * hl * u_highlight * glass;

  if (u_clear > 0.001) {
    float bev = exp(-sq(sideD / 1.2));
    float sh = exp(-max(0.0, -sideD) / 10.0) * step(sideD, 0.0);
    col.x += bev * 0.06 - sh * 0.025 * u_shadow * 3.0;
  }

  col.x += fx_grain(gl_FragCoord.xy, 0.0) * 0.006;
  fxColor = vec4(fx_dither(fx_rgb(col)), 1.0);
}
`;function h(n,c,u=1){let[,l,s]=e.lch(n);return l>.03&&c>=.5&&(s>250&&s<300?s=Math.max(236,s-26):s>=300&&s<340&&(s=Math.min(352,s+20))),e.fromLch([c,l*u,s])}function g(n,c,u){const{bg:l,ink:s,accent:a}=n,t=c.background>.5,[o]=e.lab(l),[i]=e.lab(s),r=i>o?-1:1,m=e.lighten(l,r*.015);if(u==="dark"){const f=e.lab(a)[0];return{near:m,far:e.mix(l,a,.08),lightK:1.15,k:[e.mix(l,h(a,Math.max(.55,Math.min(.7,f))),t?.85:.6),e.mix(l,h(a,.4,.9),.75),e.mix(l,h(a,.86,.5),.55)]}}if(u==="colour"){const f=o;return{near:m,far:e.lighten(l,-r*.05),lightK:1.1,k:[a,h(l,Math.max(.2,f-.14),1),h(l,Math.min(.9,f+.2),.9)]}}return{near:m,far:e.mix(l,a,.06),lightK:1,k:[t?a:h(a,e.lab(e.mix(l,a,.5))[0],.62),e.mix(l,h(a,Math.min(.5,e.lab(a)[0]),.9),.62),e.mix(l,"#ffffff",.7)]}}function X({palette:n,params:c,rng:u,kind:l,width:s,height:a}){const t=u,o=g(n,c,l),i=s&&a?s/a:4/3,r=[(c.calmX-.5)*i,.5-c.calmY],m=[r[0]<0?i/2:-i/2,r[1]<0?.5:-.5],f=Math.max(.3,Math.hypot(m[0]-r[0],m[1]-r[1])),v=[(m[0]-r[0])/f,(m[1]-r[1])/f],p=r[0]<0?1:-1,b=(y,x)=>Math.max(-x,Math.min(x,y)),d=c.background>.5?[b(p*i*(.16+.08*t()),i/2-.25),.04+.12*(t()-.5),.36+.06*t(),t()*6.283]:[b(p*i*(.16+.1*t()),i/2-.15),.06+.16*(t()-.5),.36+.08*t(),t()*6.283],k=[d[0]-p*(.18+.1*t()),d[1]+(t()<.5?1:-1)*(.2+.08*t()),.2+.08*t(),t()*6.283],w=[b(d[0]+p*(.22+.12*t()),i/2),d[1]-.26-.1*t(),.2+.07*t(),t()*6.283];return{u_kNear:e.labVec(o.near),u_kFar:e.labVec(o.far),u_k0:e.labVec(o.k[0]),u_k1:e.labVec(o.k[1]),u_k2:e.labVec(o.k[2]),u_lightK:o.lightK,u_firm0:e.hueDistance(n.bg,o.k[0])>80?.8:.45,u_calmP:r,u_dir:v,u_span:f,u_b0:d,u_b1:k,u_b2:w}}export default{id:"fluted-glass",name:"Fluted glass",family:"material",params:_,mount(n,{palette:c,params:u,seed:l}){return q(n,{frag:W,schema:_,params:u,palette:c,seed:l,uniforms:X,still:5,fallback:({palette:s,params:a,kind:t})=>{const o=g(s,a,t).k;return`${`repeating-linear-gradient(${90+a.angle}deg, rgba(255,255,255,0.07) 0 1px, transparent 1px ${a.ribWidth-2}px, rgba(0,0,0,0.08) ${a.ribWidth-1}px ${a.ribWidth}px)`}, ${M({...s,accent:o[0]},{at:`${(1-a.calmX)*100}% 45%`,tint:1})}`}})}};
