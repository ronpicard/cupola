/**
 * The view outside, drawn in one full-screen pass behind everything else. Each pixel traces a ray
 * from the station: it either hits the Earth or continues to the stars, and both are seen through
 * a simulated atmosphere. Lengths are in Earth radii.
 */

export const EARTH_VERTEX = /* glsl */ `
uniform mat4 uInverseProjection;
varying vec3 vRay;
void main() {
  vec2 ndc = position.xy;
  // All far-plane points share one depth, so the ray can be interpolated across the triangle.
  vec4 view = uInverseProjection * vec4(ndc, 1.0, 1.0);
  vRay = view.xyz / view.w;
  gl_Position = vec4(ndc, 1.0, 1.0);
}
`

export const EARTH_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;

uniform mat3 uWindowToEarth;
uniform vec3 uOrigin;
uniform vec3 uSun;
uniform float uEarthAngle;
uniform float uTime;
uniform float uStars;
uniform float uCityLights;
uniform float uAurora;
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform sampler2D uClouds;
uniform sampler2D uMilkyWay;
uniform sampler2D uNoise;
varying vec3 vRay;

#define PI 3.14159265
#ifndef VIEW_STEPS
#define VIEW_STEPS 14
#endif

const float SUN_POWER = 19.0;
/* The real atmosphere is a hair's breadth at this scale. Drawing it 1.5 times thicker, with the
   same total amount of air, keeps the blue line readable on a small screen. */
const float THICKEN = 1.5;
const float TOP = 1.0 + 0.0157 * THICKEN;
const float RAYLEIGH_H = 0.001256 * THICKEN;
const float MIE_H = 0.000236 * THICKEN;
const vec3 RAYLEIGH = vec3(36.9, 86.0, 211.0) / THICKEN;
const float MIE = 21.0 / THICKEN;
const vec3 OZONE = vec3(4.14, 11.98, 0.54) / THICKEN;
const float OZONE_ALT = 0.0039 * THICKEN;
const float OZONE_WIDTH = 0.0023 * THICKEN;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

/* Distances to a sphere of radius r, or -1 when missed. b is dot(origin, ray). */
vec2 sphere(float b, float oo, float r) {
  float h = b * b - (oo - r * r);
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

/* Schueler's approximation of the Chapman function: air mass along a ray leaving a sphere. */
float airMass(float X, float h, float mu) {
  float c = sqrt(X + h);
  if (mu >= 0.0) return c / (c * mu + 1.0) * exp(-h);
  float x0 = sqrt(max(1.0 - mu * mu, 0.0)) * (X + h);
  float c0 = sqrt(x0);
  return 2.0 * c0 * exp(min(X - x0, 40.0)) - c / (1.0 - c * mu) * exp(-h);
}

float ozoneAt(float alt) {
  return max(0.0, 1.0 - abs(alt - OZONE_ALT) / OZONE_WIDTH);
}

/* How much sunlight survives the trip to a point at height alt where the sun's zenith cosine is mu. */
vec3 sunlight(float alt, float mu) {
  float r = airMass(1.0 / RAYLEIGH_H, alt / RAYLEIGH_H, mu) * RAYLEIGH_H;
  float m = airMass(1.0 / MIE_H, alt / MIE_H, mu) * MIE_H;
  float o = OZONE_WIDTH / (abs(mu) + 0.09) * (mu < 0.0 ? 2.0 : 1.0) * step(alt, OZONE_ALT + OZONE_WIDTH);
  return exp(-(RAYLEIGH * r + MIE * 1.1 * m + OZONE * o));
}

vec2 mapUv(vec3 p) {
  return vec2(atan(p.y, p.x) / (2.0 * PI) + 0.5, asin(clamp(p.z, -1.0, 1.0)) / PI + 0.5);
}

/* Derivatives that ignore the jump where longitude wraps round. */
void mapGradients(vec2 uv, out vec2 dx, out vec2 dy) {
  dx = dFdx(uv);
  dy = dFdy(uv);
  dx.x -= floor(dx.x + 0.5);
  dy.x -= floor(dy.x + 0.5);
}

float fbm(vec2 p) {
  return texture2D(uNoise, p).r * 0.5 + texture2D(uNoise, p * 2.13 + 0.37).g * 0.28 + texture2D(uNoise, p * 4.71 + 0.11).b * 0.22;
}

float cloudAt(vec2 uv, vec2 dx, vec2 dy) {
  return textureGrad(uClouds, uv, dx, dy).r;
}

/* Curtains of light that hang along the auroral ovals, about 100 to 300 km up. */
vec3 aurora(vec3 origin, vec3 ray, bool hit, float dither) {
  const float LOW = 1.0 + 0.0165 * 1.35;
  const float HIGH = 1.0 + 0.0440 * 1.35;
  float b = dot(origin, ray);
  float oo = dot(origin, origin);
  vec2 outer = sphere(b, oo, HIGH);
  if (outer.y < 0.0) return vec3(0.0);
  vec2 inner = sphere(b, oo, LOW);
  // The ray crosses the lit shell once if the Earth is in the way. Otherwise it also crosses the far
  // side, after a gap where it dips below the shell.
  float t0 = max(outer.x, 0.0);
  float gapStart = inner.x > 0.0 ? inner.x : outer.y;
  float gap = inner.x > 0.0 ? inner.y - inner.x : 0.0;
  float inside = hit ? gapStart - t0 : outer.y - t0 - gap;
  if (inside <= 0.0) return vec3(0.0);
  const vec3 POLE = vec3(0.0480, -0.1543, 0.9869);
  vec3 sum = vec3(0.0);
  const int STEPS = 40;
  float stepSize = inside / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    float t = t0 + (float(i) + dither) * stepSize;
    vec3 p = origin + ray * (t > gapStart ? t + gap : t);
    float r = length(p);
    vec3 n = p / r;
    float sinLat = dot(n, POLE);
    float ring = abs(sinLat);
    if (ring < 0.82 || ring > 0.965) continue;
    float h = (r - LOW) / (HIGH - LOW);
    vec3 east = normalize(cross(POLE, n));
    float lon = atan(dot(n, vec3(0.9550, 0.2966, 0.0)), dot(n, cross(POLE, vec3(0.9550, 0.2966, 0.0))));
    // A fixed level of detail: neighbouring pixels can be looking at far-apart curtains.
    float wander = textureLod(uNoise, vec2(lon * 0.42 + uTime * 0.0016, sign(sinLat) * 0.3), 0.0).r - 0.5;
    float fold = textureLod(uNoise, vec2(lon * 1.9 - uTime * 0.004, 0.7 + sign(sinLat) * 0.1), 0.0).g - 0.5;
    float line = 0.905 + wander * 0.075 + fold * 0.022;
    float sheet = exp(-pow((ring - line) / 0.0045, 2.0)) + 0.45 * exp(-pow((ring - line - 0.021 - fold * 0.02) / 0.0035, 2.0));
    float rays = 0.45 + 1.1 * pow(textureLod(uNoise, vec2(lon * 9.0 + uTime * 0.006, 0.21), 0.0).b, 2.0);
    float patches = smoothstep(0.3, 0.62, textureLod(uNoise, vec2(lon * 0.55 - uTime * 0.0021, 0.53), 0.0).b);
    float glow = sheet * rays * patches;
    vec3 tint = mix(vec3(0.10, 1.0, 0.42), vec3(0.62, 0.16, 0.75), smoothstep(0.25, 0.95, h));
    sum += tint * glow * exp(-h * 3.2) * smoothstep(0.0, 0.05, h);
  }
  float night = smoothstep(0.02, -0.16, dot(normalize(origin + ray * (t0 + gapStart) * 0.5), uSun));
  return sum * stepSize * 30.0 * night;
}

void main() {
  vec3 ray = normalize(uWindowToEarth * vRay);
  vec3 origin = uOrigin;
  float b = dot(origin, ray);
  float oo = dot(origin, origin);
  float dither = hash(gl_FragCoord.xy + fract(uTime) * 61.0);

  // How close the ray passes to the Earth's centre decides whether it hits.
  float closest = sqrt(max(oo - b * b, 0.0));
  vec2 ground = sphere(b, oo, 1.0);
  bool hit = ground.x > 0.0;
  // Keeping the surface point defined just past the edge keeps texture gradients well behaved there.
  float groundT = -b - sqrt(max(b * b - (oo - 1.0), 0.0));
  vec3 p = normalize(origin + ray * groundT);
  vec2 uv = mapUv(p);
  vec2 dx, dy;
  mapGradients(uv, dx, dy);

  vec3 color = vec3(0.0);
  float sunDot = dot(ray, uSun);

  if (hit) {
    float mu = dot(p, uSun);
    vec3 view = -ray;
    float facing = max(dot(p, view), 0.0);
    float daylight = smoothstep(-0.12, 0.12, mu);

    vec3 land = textureGrad(uDay, uv, dx, dy).rgb;
    float water = smoothstep(0.015, 0.06, land.b - land.r * 1.12);
    // Sharpen: push each pixel away from its blurred surroundings.
    vec3 around = textureGrad(uDay, uv, dx * 5.0 + vec2(0.00035, 0.0), dy * 5.0 + vec2(0.0, 0.0007)).rgb;
    land = max(land + (land - around) * mix(0.9, 0.0, water), land * 0.35);
    // The map runs out of detail this low; fine noise stands in for fields, ridges and swell.
    vec2 fine = uv * vec2(230.0, 115.0);
    float detail = fbm(fine) - 0.5;
    float ridges = texture2D(uNoise, fine.yx * vec2(0.31, 0.62) + detail * 0.04).g - 0.5;
    land *= 1.0 + (detail * 1.15 + ridges * 0.45) * mix(1.0, 0.1, water);
    // Deserts and ice are so bright from orbit that they would wash out to white.
    land *= mix(1.0, 0.42, smoothstep(0.16, 0.75, dot(land, vec3(0.3, 0.55, 0.15))) * (1.0 - water));
    land = mix(land * 1.1, mix(land * vec3(0.36, 0.52, 0.68), vec3(0.005, 0.021, 0.056), 0.55), water);

    // Clouds, broken up at the edges so they stay crisp.
    vec2 drift = vec2(uTime * 0.0000045, 0.0);
    vec2 cuv = uv - drift;
    float base = cloudAt(cuv, dx, dy);
    float wisps = fbm(uv * vec2(96.0, 48.0) + 0.3 * detail);
    float cloud = clamp(base + (wisps - 0.55) * 0.62 * smoothstep(0.03, 0.5, base) * (1.0 - base * 0.6), 0.0, 1.0);
    float cover = smoothstep(0.06, 0.92, cloud);

    // A step towards the sun: thinner cloud there means this side is lit, thicker means shade.
    vec3 east = normalize(vec3(-p.y, p.x, 0.0));
    vec3 north = cross(p, east);
    vec2 toSun = vec2(dot(uSun, east), dot(uSun, north));
    float cosLat = max(sqrt(1.0 - p.z * p.z), 0.12);
    vec2 sunStep = toSun * vec2(1.0 / (2.0 * PI * cosLat), 1.0 / PI);
    float reach = 1.0 / max(mu + 0.12, 0.16);
    float shadowCloud = cloudAt(cuv + sunStep * 0.0016 * reach, dx, dy);
    float ahead = cloudAt(cuv + sunStep * 0.0011 * min(reach, 3.0), dx, dy);
    float shadow = 1.0 - 0.62 * smoothstep(0.15, 0.8, shadowCloud) * (1.0 - cover);
    float relief = clamp(1.0 + (base - ahead) * 2.6, 0.35, 1.55);

    vec3 sunColor = sunlight(0.0, mu) * SUN_POWER;
    vec3 cloudSun = sunlight(0.0016 * THICKEN, mu + 0.012) * SUN_POWER;
    vec3 sky = vec3(0.10, 0.19, 0.38) * smoothstep(-0.13, 0.25, mu) * 1.6;

    vec3 surface = land / PI * (sunColor * max(mu, 0.0) * shadow + sky);

    // Sun glinting off the sea.
    vec3 halfway = normalize(view + uSun);
    float nh = max(dot(p, halfway), 0.0);
    float a2 = 0.022;
    float d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(view, halfway), 0.0), 5.0);
    float ripple = 0.72 + 0.7 * fbm(fine * 1.7);
    surface += water * sunColor * min(d * fresnel, 1.6) * 0.075 * ripple * smoothstep(-0.02, 0.1, mu) * shadow;

    vec3 cloudColor = vec3(0.92) / PI * (cloudSun * (max(mu, 0.0) * 0.86 + 0.05 * smoothstep(-0.05, 0.1, mu)) * relief + sky * 1.25);
    surface = mix(surface, cloudColor, cover * 0.96);

    // City lights, sharp in clear air and a soft glow through cloud.
    float night = smoothstep(0.03, -0.11, mu);
    if (night > 0.0 && uCityLights > 0.0) {
      float sharp = textureGrad(uNight, uv, dx, dy).r;
      float soft = textureGrad(uNight, uv, dx * 9.0 + vec2(0.0012, 0.0), dy * 9.0 + vec2(0.0, 0.0024)).r;
      // The map is too coarse to show streets, so fine noise splits each glow into points.
      float grainA = texture2D(uNoise, uv * vec2(620.0, 310.0)).g;
      float grainB = texture2D(uNoise, uv.yx * vec2(700.0, 1400.0) + 0.3).b;
      float sparkle = 0.12 + 5.5 * pow(grainA * grainB, 1.55);
      vec3 street = mix(vec3(1.0, 0.50, 0.17), vec3(1.0, 0.80, 0.52), smoothstep(0.25, 0.95, sharp));
      vec3 lamps = street * pow(sharp, 1.9) * 1.9 * sparkle + vec3(1.0, 0.55, 0.22) * soft * 0.045;
      surface += lamps * (1.0 - 0.82 * cover) * night * uCityLights;
      surface += vec3(1.0, 0.6, 0.3) * soft * 0.12 * cover * night * uCityLights;
      // A trace of moonlight so coasts and cloud tops still read.
      surface += (land * 0.5 + cover * 0.11) * vec3(0.32, 0.44, 0.75) * 0.13 * night;
    }
    color = surface;
  } else {
    // Stars come from the sky frame, which turns relative to the Earth.
    float c = cos(uEarthAngle);
    float s = sin(uEarthAngle);
    vec3 skyRay = vec3(ray.x * c - ray.y * s, ray.x * s + ray.y * c, ray.z);
    vec2 skyUv = vec2(0.5 - atan(skyRay.y, skyRay.x) / (2.0 * PI), asin(clamp(skyRay.z, -1.0, 1.0)) / PI + 0.5);
    vec2 sdx, sdy;
    mapGradients(skyUv, sdx, sdy);
    vec3 band = textureGrad(uMilkyWay, skyUv, sdx, sdy).rgb;
    color = pow(band, vec3(1.35)) * 0.20 * uStars;
    // The sun's disc. Bloom turns this into the glare.
    float disc = smoothstep(cos(0.0072), cos(0.0056), sunDot);
    color += vec3(1.0, 0.96, 0.9) * disc * 260.0;
  }

  // Walk through the air. Steps bunch up where it is thickest: near the ground or the lowest point.
  vec2 air = sphere(b, oo, TOP);
  vec3 through = vec3(1.0);
  vec3 scattered = vec3(0.0);
  if (air.y > 0.0) {
    float t0 = max(air.x, 0.0);
    float t1 = hit ? groundT : air.y;
    float mid = hit ? t1 : -b;
    float halfLength = hit ? t1 - t0 : (t1 - t0) * 0.5;
    float phaseR = 0.0597 * (1.0 + sunDot * sunDot);
    const float G = 0.78;
    float phaseM = 0.1193 * ((1.0 - G * G) * (1.0 + sunDot * sunDot)) / ((2.0 + G * G) * pow(1.0 + G * G - 2.0 * G * sunDot, 1.5));
    float tauR = 0.0;
    float tauM = 0.0;
    float tauO = 0.0;
    float previous = -1.0;
    float span = hit ? 1.0 : 2.0;
    for (int i = 0; i < VIEW_STEPS; i++) {
      float next = -1.0 + span * float(i + 1) / float(VIEW_STEPS);
      float at = mix(previous, next, 0.35 + 0.3 * dither);
      float a0 = previous * abs(previous);
      float a1 = next * abs(next);
      float t = mid + at * abs(at) * halfLength;
      float ds = (a1 - a0) * halfLength;
      previous = next;
      vec3 q = origin + ray * t;
      float r = length(q);
      float alt = max(r - 1.0, 0.0);
      float mu = dot(q, uSun) / r;
      float dr = exp(-alt / RAYLEIGH_H) * ds;
      float dm = exp(-alt / MIE_H) * ds;
      float dz = ozoneAt(alt) * ds;
      vec3 here = exp(-(RAYLEIGH * (tauR + dr * 0.5) + MIE * 1.1 * (tauM + dm * 0.5) + OZONE * (tauO + dz * 0.5)));
      vec3 lit = sunlight(alt, mu);
      // Light bounced more than once fills in the blue that single scattering misses.
      vec3 again = vec3(0.10, 0.18, 0.30) * smoothstep(-0.16, 0.2, mu) * 0.42;
      scattered += here * (lit * (RAYLEIGH * dr * phaseR + MIE * dm * phaseM) + again * RAYLEIGH * dr * 0.0796);
      tauR += dr;
      tauM += dm;
      tauO += dz;
    }
    through = exp(-(RAYLEIGH * tauR + MIE * 1.1 * tauM + OZONE * tauO));
  }
  color = color * through + scattered * SUN_POWER;

  // Airglow: the faint green and amber shell that outlines the night side.
  if (uStars > 0.0) {
    float tangent = closest - 1.0;
    float shell = exp(-pow((tangent - 0.0215) / 0.0022, 2.0)) + 0.35 * exp(-pow((tangent - 0.017) / 0.006, 2.0));
    vec3 lowest = normalize(origin - ray * b);
    float dark = smoothstep(0.05, -0.12, dot(lowest, uSun));
    if (b < 0.0 && !hit) color += vec3(0.10, 0.20, 0.075) * shell * 0.30 * dark * uStars;
    if (uAurora > 0.0) color += aurora(origin, ray, hit, dither) * uAurora * uStars;
  }

  gl_FragColor = vec4(max(color, 0.0), 1.0);
}
`

export const STAR_VERTEX = /* glsl */ `
attribute float aMagnitude;
attribute vec3 aColor;
uniform mat3 uSkyToWindow;
uniform vec3 uOriginWindow;
uniform float uPixelScale;
uniform float uStars;
varying vec3 vColor;
void main() {
  vec3 dir = uSkyToWindow * position;
  float b = dot(uOriginWindow, dir);
  float closest = sqrt(max(dot(uOriginWindow, uOriginWindow) - b * b, 0.0));
  // Hidden behind the Earth, and dimmed close to it by the thick air.
  float clear = b > 0.0 ? 1.0 : smoothstep(1.002, 1.014, closest);
  float flux = pow(2.512, -aMagnitude);
  float size = clamp(1.25 + pow(flux, 0.32) * 2.1, 1.25, 5.0) * uPixelScale;
  vColor = aColor * clamp(pow(flux, 0.62) * 5.5, 0.03, 7.0) * clear * uStars;
  vec4 clip = projectionMatrix * vec4(dir, 1.0);
  gl_Position = vec4(clip.xy, clip.w * 0.999999, clip.w);
  if (dir.z > -0.02 || clear * uStars <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = size;
}
`

export const STAR_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vColor * exp(-d * 3.2), 1.0);
}
`
