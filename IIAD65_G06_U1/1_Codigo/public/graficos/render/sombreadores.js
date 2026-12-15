const vertexShader = `
  attribute vec3 position, normal;
  attribute float time;
  uniform mat4 model;
  uniform vec3 right, up, target;
  uniform mediump vec3 back;
  uniform float cameraDistance, aspect;
  uniform mediump float probePass, projection;
  varying mediump vec3 vNormal, vWorld, vObject;
  varying mediump float vTime;
  void main() {
    vec3 world = (model * vec4(position, 1.0)).xyz;
    vec3 centered = world - target;
    float depth = cameraDistance - dot(centered, back);
    vec2 xy = vec2(dot(centered,right)*2.55/aspect, dot(centered,up)*2.55);
    if (projection > .5) gl_Position = vec4(xy/cameraDistance, (2.0*depth-100.1)/99.9, 1.0);
    else gl_Position = vec4(xy, depth*100.1/99.9-.2*100.0/99.9, depth);
    gl_PointSize = 5.0;
    gl_Position.z -= probePass * .00015 * gl_Position.w;
    vNormal = mat3(model) * normal;
    vWorld = world; vObject = position; vTime = time;
  }
`;
const fragmentShader = `
  precision mediump float;
  uniform vec2 selection;
  uniform vec3 surfaceColor, selectionColor, lightDirection, eye, back;
  uniform float wire, linePass, lightTheme, shading, textureMode;
  uniform float ambient, diffuseStrength, specular, shininess;
  uniform mediump float probePass, projection;
  varying mediump vec3 vNormal, vWorld, vObject;
  varying mediump float vTime;
  void main() {
    bool selected = vTime >= selection.x && vTime <= selection.y;
    vec3 base = selected ? selectionColor : surfaceColor;
    float pattern = 0.0;
    if (textureMode > .5) pattern = mod(floor(vTime*24.0),2.0);
    if (textureMode > 1.5) pattern = mod(floor(vTime*24.0)+floor((atan(vObject.y,vObject.x)+3.141593)*8.0/3.141593),2.0);
    base *= mix(1.0,.48,pattern);
    vec3 n = normalize(vNormal), l = normalize(lightDirection);
    float d = max(0.0,dot(n,l));
    vec3 color = base;
    if (shading > .5) color = base*(ambient+diffuseStrength*d);
    if (shading > 1.5 && d > 0.0) {
      vec3 v = projection > .5 ? back : normalize(eye-vWorld);
      color += vec3(specular*pow(max(dot(reflect(-l,n),v),0.0),shininess));
    }
    if (wire > .5) color = linePass > .5 ? base*.9 : mix(color*.16,mix(color,vec3(.90,.94,.98),.89),lightTheme);
    if (probePass > .5) color = mix(vec3(1.0,.83,.47),vec3(.61,.36,.02),lightTheme);
    gl_FragColor = vec4(color,1.0);
  }
`;

export { vertexShader, fragmentShader };
