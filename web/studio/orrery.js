// A view through a fixed rectangular window at z=0. Casting rays from the
// moving eye through that rectangle gives an asymmetric perspective frustum.
const vertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position;
  gl_Position = vec4(position, 0., 1.);
}`;

const fragment = `
precision highp float;
varying vec2 uv;
uniform float aspect, time;
uniform vec3 eye, tint;
uniform sampler2D grain;

const vec3 axis = vec3(-.324, .886, .332);
const vec3 sun = vec3(-.833, .50, -.235);
const vec3 planet = vec3(0., .045, -1.8);
const float radius = .91;

float noise(vec2 p) {
  return texture2D(grain, p / 256.).r;
}
float clouds(vec2 p) {
  float sum = 0.;
  for(int i = 0; i < 5; i++) {
    sum += noise(p) * exp2(-float(i) - 1.);
    p = mat2(1.72, 1.22, -1.22, 1.72) * p;
  }
  return sum;
}
vec3 stars(vec2 p, float density) {
  vec4 seed = texture2D(grain, (floor(p) + .5) / 256.);
  vec2 xy = fract(p) - .18 - seed.xy * .64;
  float r = dot(xy, xy);
  float glow = exp(-r * 320.) + .09 * exp(-r * 52.) * (1. - smoothstep(.012, .032, r));
  vec3 color = mix(vec3(1., .74, .46), vec3(.55, .85, 1.), seed.w);
  return color * glow * smoothstep(1. - density, 1., seed.z);
}
vec3 sky(vec3 ray) {
  vec2 p = ray.xy / -ray.z;
  float dust = clouds(p * 7.);
  float band = exp(-abs(p.y - p.x * .4 + .15 * dust) * 9.);
  vec3 fog = mix(vec3(.18, .11, .32), tint * .36, dust);
  return vec3(.003, .007, .018) + fog * dust * dust * band
      + stars(p * 125., .19) * .48 + stars(p * 41., .085);
}

// Closest point on ray to sphere center and perpendicular distance squared.
vec2 approach(vec3 ray, vec3 center) {
  vec3 c = center - eye;
  float t = dot(c, ray);
  return vec2(t, dot(c, c) - t * t);
}
float ringMask(float r) {
  float band = smoothstep(1.15, 1.43, r) - smoothstep(2.11, 2.19, r);
  float gap = smoothstep(0., .018, abs(r - 1.78) - .035);
  float fine = noise(vec2(94. * r, 0.)) * .42 + noise(vec2(360. * r, 0.)) * .33;
  return .88 * (band * gap * (.25 + fine))
      + .33 * (1. - smoothstep(.001, .014, abs(r - 2.27)));
}

vec3 giant(vec3 ray, vec3 normal) {
  // Latitude and longitude are measured relative to the tilted ring axis.
  float latitude = dot(normal, axis);
  float longitude = atan(dot(normal, cross(axis, vec3(0., 0., 1.))), normal.z);
  vec2 p = vec2(longitude * 3. + time * .12, latitude * 19.);
  float h = latitude + .10 * (clouds(p) - .5);
  float belts = clouds(vec2(p.x, h * 68.));
  float striation = .38 * sin(h * 28.) + .16 * sin(h * 64.) + belts;
  vec3 albedo = mix(tint * .15, tint, smoothstep(-.18, .91, striation));
  albedo = mix(albedo, vec3(.95, .88, .76), smoothstep(.56, 1.25, striation) * .8);

  vec3 origin = normal * radius;
  float t = -dot(origin, axis) / dot(sun, axis);
  float shadow = t > 0. ? ringMask(length(origin + sun * t)) : 0.;
  float light = max(dot(normal, sun), 0.) * (1. - .82 * shadow);
  float rim = pow(max(0., 1. + dot(normal, ray)), 3.);
  return albedo * (.025 + 1.48 * light) + vec3(.003, .005, .016)
      + tint * rim * (.19 + 1.7 * light);
}

vec3 moon(vec3 color, vec3 ray, vec3 center, float size, vec3 stone) {
  vec2 hit = approach(ray, center);
  if (hit.y > size * size) return color;
  vec3 n = (eye + ray * (hit.x - sqrt(size * size - hit.y)) - center) / size;
  float light = max(0., dot(n, sun));
  float craters = clouds(n.xy * 10. + n.z * 2.);
  return stone * (.018 + light * (craters + .42))
      + vec3(.005, .007, .018) + tint * .12 * pow(max(0., 1. + dot(n, ray)), 3.);
}

void main() {
  vec2 screen = uv * vec2(aspect, 1.) / min(1., aspect);
  vec3 ray = normalize(vec3(screen, 0.) - eye);
  vec3 color = sky(ray);
  color = moon(color, ray, vec3(-2.72, 1.24, -5.), .32, vec3(.61, .76, .95));

  vec2 hit = approach(ray, planet);
  float depth = 100.;
  if (hit.y < radius * radius) {
    depth = hit.x - sqrt(radius * radius - hit.y);
    color = giant(ray, (eye + depth * ray - planet) / radius);
  } else {
    float d = sqrt(hit.y) - radius;
    float glow = max(.06, dot((eye + hit.x * ray - planet) / (radius + d), sun));
    color += tint * glow * (.45 * exp(-d * 53.) + .11 * exp(-d * 3.));
  }
  // Test the ring plane against the visible surface, including its shadow.
  float t = dot(planet - eye, axis) / dot(ray, axis);
  if (t > 0. && t < depth) {
    vec3 p = eye + ray * t - planet;
    float r = length(p);
    float shade = dot(p, sun) > 0. ? 1. : smoothstep(.84, .96, length(cross(p, sun)));
    vec3 ice = mix(tint, vec3(1., .87, .76), .42 + .4 * sin(16. * r));
    color = mix(color, ice * (.08 + shade), ringMask(r));
  }

  vec3 nearMoon = vec3(.89 + .09 * sin(time * .09), -.395 + .18 * sin(time * .13), .32);
  color = moon(color, ray, nearMoon, .164, vec3(.99, .53, .28));
  vec2 motes = eye.xy + ray.xy * ((.85 - eye.z) / ray.z);
  color += stars(motes * 9. + time * vec2(.02, -.04), .066) * .63;
  gl_FragColor = vec4(pow(color, vec3(.55)) * (1. - .14 * dot(uv,uv)), 1.);
}`;

// A repeatable noise texture keeps the star field fixed as the eye moves.
function starMap() {
  const pixels = new Uint8Array(256 * 256 * 4);
  let seed = 7331;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  return pixels;
}

// On devices without WebGL keep the same moving window, projecting a point
// cloud onto the screen plane. Never substitute a camera frame for the scene.
export function pointCloud() {
  const stars = starMap();
  return {
    draw(ctx, [x, y, distance], seconds, color) {
      const { width, height } = ctx.canvas;
      const scale = Math.min(width, height) / 2;
      function project(u, v, z, size) {
        const k = distance / (distance - z);
        const px = width / 2 + (x + (u - x) * k) * scale;
        const py = height / 2 - (y + (v - y) * k) * scale;
        ctx.fillRect(px, py, size * k, size * k);
      }
      ctx.save();
      ctx.fillStyle = "#070d1c";
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "#cce8ffc0";
      for (let i = 0; i < 5500; i += 3) {
        project((stars[i] - 128) / 18, (stars[i + 1] - 128) / 18, -stars[i + 2] / 19, scale / 130);
      }
      ctx.fillStyle = "rgba(" + color.map(v => Math.round(v * 255)).join(",") + ", .68)";
      for (let i = 0; i < 9000; i++) {
        const a = i * 2.39996 + seconds * .1;
        const h = i < 6000 ? (i / 3000 - 1) : 0;
        const radius = i < 6000 ? Math.sqrt(1 - h * h) : 1.36 + stars[i] / 380;
        const u = radius * Math.cos(a), z = radius * Math.sin(a);
        project(.94 * u - .34 * h, .34 * u + .94 * h - .25 * z, z - 1.8, scale / 102);
      }
      ctx.restore();
    },
  };
}

function link(gl) {
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

export function createOrrery() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: false, depth: false, antialias: false });
  if (!gl) return null;
  let fallback;
  const program = link(gl);
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "position");
  const vertices = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 3, 3, -1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, starMap());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const uniform = name => gl.getUniformLocation(program, name);
  const eye = uniform("eye"), time = uniform("time"), tint = uniform("tint"), aspect = uniform("aspect");

  return {
    draw(ctx, view, seconds, color) {
      if (gl.isContextLost()) {
        fallback ??= pointCloud();
        return fallback.draw(ctx, view, seconds, color);
      }
      const { width, height } = ctx.canvas;
      const scale = Math.min(1, 1280 / Math.max(width, height));
      const w = Math.round(width * scale), h = Math.round(height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform1f(aspect, width / height);
      gl.uniform3fv(eye, view);
      gl.uniform1f(time, seconds);
      gl.uniform3fv(tint, color);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      ctx.drawImage(canvas, 0, 0, width, height);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(vertices);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
