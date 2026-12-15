/* Matrices en orden de columnas; vectores columna. Sin dependencias. */
(function (root) {
  'use strict';
  const defaults = Object.freeze({tx:0,ty:0,tz:0,rx:0,ry:0,rz:0,scale:1,projection:0,shading:2,texture:0,azimuth:-25,elevation:55,ambient:.27,diffuse:.79,specular:.3,shininess:32});
  const identity = () => [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  function multiply(a,b) {
    const out=Array(16).fill(0);
    for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)out[c*4+r]+=a[k*4+r]*b[c*4+k];
    return out;
  }
  function config(input={}) {
    const out={...defaults};
    const ranges={tx:[-2,2],ty:[-2,2],tz:[-2,2],rx:[-180,180],ry:[-180,180],rz:[-180,180],scale:[.5,2],projection:[0,1],shading:[0,2],texture:[0,2],azimuth:[-180,180],elevation:[0,85],ambient:[0,1],diffuse:[0,1],specular:[0,1],shininess:[4,96]};
    for(const [key,[min,max]] of Object.entries(ranges))if(Number.isFinite(input[key]))out[key]=Math.max(min,Math.min(max,input[key]));
    for(const key of ['projection','shading','texture'])out[key]=Math.round(out[key]);
    return out;
  }
  function model(input) {
    const p=config(input), rad=Math.PI/180;
    const [cx,sx,cy,sy,cz,sz]=[Math.cos(p.rx*rad),Math.sin(p.rx*rad),Math.cos(p.ry*rad),Math.sin(p.ry*rad),Math.cos(p.rz*rad),Math.sin(p.rz*rad)];
    const t=identity();t[12]=p.tx;t[13]=p.ty;t[14]=p.tz;
    const x=[1,0,0,0,0,cx,sx,0,0,-sx,cx,0,0,0,0,1];
    const y=[cy,0,-sy,0,0,1,0,0,sy,0,cy,0,0,0,0,1];
    const z=[cz,sz,0,0,-sz,cz,0,0,0,0,1,0,0,0,0,1];
    const s=identity();s[0]=s[5]=s[10]=p.scale;
    return [z,y,x,s].reduce(multiply,t);
  }
  function point(m,p) {return [0,1,2].map(r=>m[r]*p[0]+m[4+r]*p[1]+m[8+r]*p[2]+m[12+r]);}
  function light(input) {const p=config(input),a=p.azimuth*Math.PI/180,e=p.elevation*Math.PI/180;return [Math.cos(e)*Math.cos(a),Math.sin(e),Math.cos(e)*Math.sin(a)];}
  root.FormaCourse=Object.freeze({defaults,identity,multiply,config,model,point,light});
})(typeof window==='undefined'?globalThis:window);
