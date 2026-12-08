// GLSL shaders for the fog mirror (WebGL 1)
export const QUAD_VS = `attribute vec2 p;varying vec2 vq;void main(){vq=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
export const SH = {
 down: `precision mediump float;varying vec2 vq;uniform sampler2D uSrc;uniform vec4 uCrop,uCover;uniform float uMirror;
  void main(){vec2 s=vec2(vq.x,1.-vq.y);if(uMirror>.5)s.x=1.-s.x;
    vec2 uv=uCrop.xy+s*uCrop.zw;
    float inside=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
    gl_FragColor=mix(texture2D(uSrc,uCover.xy+s*uCover.zw),texture2D(uSrc,clamp(uv,0.,1.)),inside);}`,
 blur: `precision mediump float;varying vec2 vq;uniform sampler2D uT;uniform vec2 uDir;
  void main(){vec3 c=texture2D(uT,vq).rgb*.2270270;
  c+=texture2D(uT,vq+uDir*1.3846154).rgb*.3162162;c+=texture2D(uT,vq-uDir*1.3846154).rgb*.3162162;
  c+=texture2D(uT,vq+uDir*3.2307692).rgb*.0702703;c+=texture2D(uT,vq-uDir*3.2307692).rgb*.0702703;gl_FragColor=vec4(c,1.);}`,
 decay: `precision mediump float;varying vec2 vq;uniform sampler2D uT;uniform float uDec,uLocal,uRad,uAspect,uSeed,uClear;uniform vec2 uMouth;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
    float m=texture2D(uT,vq).a;
    // breath: extra fog around the mouth, fading out to the edge of the breath cloud
    float fall=uLocal>0.?1.-smoothstep(uRad*.3,uRad,length((vq-uMouth)*vec2(uAspect,1.))):0.;
    float loc=uLocal*fall;
    // dithering so tiny amounts still add up smoothly on an 8-bit mask
    float n=loc>0.?(h(vq*917.3+uSeed)-.5)/255.:0.;
    gl_FragColor=vec4(clamp(m-uDec-loc+n+uClear,0.,1.));}`,   // uClear > 0 wipes the whole mirror clear
 comp: `precision mediump float;varying vec2 vq;
  uniform sampler2D uSrc,uBlur,uMask,uDrops;uniform vec4 uCrop;uniform vec2 uMpx,uRes;uniform float uMirror,uDens,uDropsOn,uAspect;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
  float M(vec2 u){return texture2D(uMask,u).a;}
  void main(){
    vec2 s=vec2(vq.x,1.-vq.y);
    float m=M(vq);
    vec2 e=uMpx*1.5;
    vec2 g=vec2(M(vq+vec2(e.x,0.))-M(vq-vec2(e.x,0.)),M(vq+vec2(0.,e.y))-M(vq-vec2(0.,e.y)));
    vec2 ss=s-vec2(g.x,-g.y)*.005; if(uMirror>.5)ss.x=1.-ss.x;
    vec2 uv=uCrop.xy+ss*uCrop.zw;
    vec3 b=texture2D(uBlur,vq).rgb;
    float inside=smoothstep(0.,.003,uv.x)*smoothstep(1.,.997,uv.x)*smoothstep(0.,.003,uv.y)*smoothstep(1.,.997,uv.y);
    vec3 sharp=mix(b,texture2D(uSrc,clamp(uv,0.,1.)).rgb,inside);
    vec2 a=s*vec2(uAspect,1.);
    float n=vn(a*2.5)*.6+vn(a*8.)*.4;
    float dens=clamp(uDens*(.86+.28*n),0.,.97);
    vec3 fog=mix(b*1.03+.02,vec3(.91,.93,.94),dens);
    fog+=(h(floor(s*uRes))-.5)*.028;
    if(uDropsOn>.5){vec4 d=texture2D(uDrops,s);fog=mix(fog,d.rgb,d.a);}
    float c=smoothstep(.04,.82,m);
    vec3 col=mix(fog,sharp,c);
    float rim=c*(1.-c)*4.;
    col=col*(1.-rim*.07)+rim*.045;
    gl_FragColor=vec4(col,1.);}`,
};
export const STAMP_VS = `attribute vec4 a;uniform vec2 uM;varying float hd;
  void main(){gl_Position=vec4(a.x/uM.x*2.-1.,1.-a.y/uM.y*2.,0.,1.);gl_PointSize=a.z;hd=a.w;}`;
export const STAMP_FS = `precision mediump float;varying float hd;
  void main(){float d=length(gl_PointCoord-.5)*2.;float v=1.-smoothstep(hd,1.,d);gl_FragColor=vec4(v);}`;

