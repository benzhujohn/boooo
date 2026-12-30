import{W as mt,S as ue,N as vt,a as pt,O as ht,B as gt,F as Fe,T as bt,b as xt,R as Pe,L as E,D as ze,c as ke,V as B,d as wt,G as yt,e as Q,f as ee,M as St,C as Mt,g as Tt,h as Ne,E as Ct,i as Le}from"./three-DUeaC5Qt.js";const At=Object.freeze({frost:.46,refraction:.62,scale:1.05,dispersion:.32,specular:.78,grid:.58,lightFollow:.9,vignette:.34}),Re=Object.freeze({frost:[0,1],refraction:[0,1],scale:[.4,2.5],dispersion:[0,1],specular:[0,1],grid:[0,1],lightFollow:[0,1],vignette:[0,1]}),Bt=Object.freeze({dprMax:1.75,renderScale:1,chromatic:!0,onDemand:!1,ambient:!0}),_e=1920/1200,De=22e5,Ft=.85,Pt=1.45,te=2.5,oe=.4,We=-1.2,Ee=-.026,Nt=Object.freeze([-.45,1.05,3.85]),Lt=`
out vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`,Rt=`
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uFromTex;
uniform sampler2D uToTex;
uniform sampler2D uNormalMap;
uniform float uMix;

uniform vec2 uResolution;
uniform float uAspect;
uniform float uCssWidth;
uniform float uCssHeight;
uniform vec2 uBgScale;
uniform vec2 uBgOffset;

uniform float uFrost;
uniform float uRefraction;
uniform float uScale;
uniform float uDispersion;
uniform float uChromatic;
uniform float uSpecular;
uniform float uGrid;
uniform float uLightFollow;
uniform float uVignette;

uniform float uTime;
uniform float uWallTime;
uniform float uPaused;
uniform vec4 uRipples[4];

// 3D pinhole camera & 3D glass board rig
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanHalfFov;
uniform vec3 uPlaneT;
uniform vec3 uPlaneB;
uniform vec3 uBoardNormal;
uniform vec3 uLightWorldPos;   // Fixed point light BEHIND camera — constant world position, never follows mouse
uniform float uBgPlaneZ;
uniform vec2 uBgSpan;
uniform float uGridWorldPitch;
uniform float uBubbleAmt;   // Underwater bubble lens field strength behind glass (scene-weighted)
uniform float uWhaleAmt;    // Nocturne (月汐墨潮) whale & fish silhouettes visibility (0..1)

vec3 linearToSrgb(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec2 coverUvFromBgWorld(vec2 worldXY) {
  vec2 screenUV = worldXY / uBgSpan + 0.5;
  return screenUV;
}
vec3 sampleLayer(sampler2D tex, vec2 baseUV, vec2 offsetUV, float lod) {
  vec2 uv = baseUV + offsetUV;
  if (uChromatic > 0.5) {
    vec2 disp = offsetUV * (uDispersion * 0.22); // gentle dispersion (no colored rim outlines)
    float r = textureLod(tex, clamp(uv - disp, 0.001, 0.999), lod).r;
    float g = textureLod(tex, clamp(uv, 0.001, 0.999), lod).g;
    float b = textureLod(tex, clamp(uv + disp, 0.001, 0.999), lod).b;
    return vec3(r, g, b);
  }
  return textureLod(tex, clamp(uv, 0.001, 0.999), lod).rgb;
}

float hashN(vec2 p) {
  // Non-sine hash12 (Hoskins): trig-free and smooth-free, ~5x cheaper than sin-hash on mobile/SwiftShader
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hashN(i);
  float b = hashN(i + vec2(1.0, 0.0));
  float c = hashN(i + vec2(0.0, 1.0));
  float d = hashN(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 frostGrad(vec2 p) {
  float e = 0.65;
  float n0 = vnoise(p);
  float nx = vnoise(p + vec2(e, 0.0));
  float ny = vnoise(p + vec2(0.0, e));
  return vec2(nx - n0, ny - n0) / e;
}

// ---- Procedural underwater bubbles & marine life (all behind glass, refracted & frost-softened) ----
vec4 hash4b(vec2 p) {
  // Dave Hoskins hash-without-sine: no trig, fast on mobile GPUs & software rasterizers
  vec4 p4 = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}

float sminb(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdEllb(vec2 p, vec2 c, vec2 r, float ang) {
  vec2 q = p - c;
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 l = vec2(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
  vec2 rr = max(r, vec2(1e-4));
  float k0 = length(l / rr);
  float k1 = length(l / (rr * rr));
  return k0 * (k0 - 1.0) / max(k1, 1e-4);
}

// Underwater bubble layer in screen-aspect-corrected space (1 unit = viewport height).
// Returns vec4(lensOffsetWorld.xy, silverRim, interiorShade).
// Air bubble in water acts as a diverging lens + strong total-internal-reflection silver rim.
vec4 bubbleLayer(vec2 cp, float scale, float speed, float density, float seed, float t, float edgeSoft) {
  vec2 g = cp * scale + vec2(seed * 13.7, seed * 7.3);
  g.y -= t * speed * scale;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  vec4 h = hash4b(cell + seed * 19.19);
  if (h.w > density) return vec4(0.0); // empty cell: skip rim/lens math

  vec2 c = vec2(0.26, 0.26) + 0.48 * h.xy;
  c.x += sin(t * 0.85 + h.z * 6.28318) * 0.045; // bubble sway while rising
  float r = 0.075 + 0.155 * fract(h.x * 7.31 + h.y * 3.17);
  vec2 dv = f - c;
  float dd = length(dv) / r;
  if (dd > 1.6) return vec4(0.0);

  float softD = clamp(edgeSoft / max(r / scale, 1e-4), 0.07, 0.34);
  float body = clamp((1.06 - dd) / max(softD * 1.6, 0.08), 0.0, 1.0);

  // Diverging (fisheye-minify) lens offset in world screen-height units
  vec2 lens = (dv / scale) * 0.28 * body;

  // Rational-falloff silver rim (no exp) + directional upper-left brightness + catchlight
  float rq = (dd - 0.88) / max(0.07, softD * 0.45);
  float ring = 1.0 / (1.0 + rq * rq * 22.0);
  float ndl = clamp(0.56 - dv.x * 0.9 / r + dv.y * 1.1 / r, 0.05, 1.0);
  vec2 ds = (dv - vec2(-0.28 * r, 0.32 * r)) / max(r * 0.20, 1e-4);
  float specDot = (1.0 / (1.0 + dot(ds, ds) * 14.0)) * 0.5;
  float rim = ring * ndl + specDot;

  // Interior darkening for air-bubble volume
  float shade = body * 0.13 * clamp(1.0 - dd * 0.9, 0.0, 1.0);
  return vec4(lens, rim, shade);
}

// Exact 2D round-cone (tapered capsule) SDF — smooth organic taper without cylindrical sausage sides
float sdRoundConeB(vec2 p, vec2 a, vec2 b, float r1, float r2) {
  vec2 ba = b - a;
  float l2 = dot(ba, ba);
  float rr = r1 - r2;
  float a2 = l2 - rr * rr;
  float il2 = 1.0 / l2;
  vec2 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  vec2 xp = pa * l2 - ba * y;
  float x2 = dot(xp, xp);
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(max(x2 * a2 * il2, 0.0)) + y * rr) * il2 - r1;
}

float sdTriB(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
  vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
  vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)),
                   vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))),
                   vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(max(d.x, 0.0)) * sign(d.y);
}

// Humpback whale SDF. Local x: nose at -0.46 (faces -x), tail fluke tips at ~+0.55; local y: dorsal up.
float whaleBodySDF(vec2 p, float t) {
  float tailW = smoothstep(-0.34, 0.46, p.x);
  float wave = sin(t * 1.35 - p.x * 6.0) * (0.003 + 0.020 * tailW);
  vec2 q = vec2(p.x, p.y - wave);

  // Sculpted body: rounded rostrum -> deep front-third belly -> long taper to narrow caudal peduncle
  float d = length(q - vec2(-0.405, 0.0)) - 0.050;
  d = sminb(d, sdRoundConeB(q, vec2(-0.405, 0.0), vec2(-0.28, 0.004), 0.050, 0.096), 0.04);
  d = sminb(d, sdRoundConeB(q, vec2(-0.28, 0.004), vec2(-0.08, 0.010), 0.096, 0.108), 0.06);
  d = sminb(d, sdRoundConeB(q, vec2(-0.08, 0.010), vec2(0.14, 0.012), 0.108, 0.056), 0.065);
  d = sminb(d, sdRoundConeB(q, vec2(0.14, 0.012), vec2(0.38, 0.014), 0.056, 0.024), 0.045);

  // Small falcate dorsal fin on rear back
  d = sminb(d, sdRoundConeB(q, vec2(0.17, 0.050), vec2(0.225, 0.068), 0.018, 0.005), 0.016);

  // Broad triangular notched caudal flukes
  float flap = sin(t * 1.35 - 2.4) * 0.018;
  float fUp = sdTriB(q, vec2(0.33, 0.024), vec2(0.575, 0.118 + flap), vec2(0.425, 0.002 + flap * 0.4));
  float fDn = sdTriB(q, vec2(0.33, 0.004), vec2(0.56, -0.108 + flap), vec2(0.42, 0.0 + flap * 0.4));
  d = sminb(d, fUp, 0.014);
  d = sminb(d, fDn, 0.014);

  // Signature long swept humpback pectoral fin (one broad graceful wing + tucked far fin)
  float finNear = sdRoundConeB(q, vec2(-0.24, -0.074), vec2(-0.035, -0.222), 0.031, 0.0065);
  float finFar = sdRoundConeB(q, vec2(-0.19, -0.062), vec2(-0.06, -0.158), 0.022, 0.006);
  d = sminb(d, finFar, 0.028);
  d = sminb(d, finNear, 0.034);
  return d;
}

float fishSDF(vec2 p, float wag) {
  float d = sdEllb(p, vec2(0.08, 0.0), vec2(0.40, 0.165), 0.0);
  float tail = sdTriB(p, vec2(-0.22, 0.0), vec2(-0.55, 0.20 + wag * 0.10), vec2(-0.55, -0.20 + wag * 0.10));
  return sminb(d, tail, 0.03);
}

void main() {
  float aspect = uAspect;

  // 1. Perspective ray from camera -> intersect the 3D glass board plane
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rd = normalize(uCamRight * (ndc.x * aspect * uTanHalfFov) + uCamUp * (ndc.y * uTanHalfFov) + uCamFwd);
  float denom = min(dot(rd, uBoardNormal), -0.05);
  vec3 hitP = uCamPos + rd * (dot(-uCamPos, uBoardNormal) / denom);

  // Board-local coordinates converted to screen-width-equivalent units so Lumen's lens formula stays calibrated
  float worldH = 2.0 * uCamPos.z * uTanHalfFov;
  float worldW = worldH * aspect;
  vec2 localP = vec2(dot(hitP, uPlaneT), dot(hitP, uPlaneB));
  vec2 boardUv = vec2(localP.x / worldW, localP.y / worldW) + 0.5; // board-centered UV (y up, square units)

  // Pebble normal map anchored on 3D board local coordinates -> foreshortens & magnifies in true perspective
  float tiles = 1.45 * uScale;
  vec2 pebbleUV = boardUv * tiles;
  vec4 nSample = texture(uNormalMap, pebbleUV);
  vec2 rawN = nSample.rg * 2.0 - 1.0;
  float roughRand = nSample.a;
  vec3 N = normalize(vec3(rawN * 2.3, 1.0));

  // Ripples computed in board-local physical coords (isotropic on tilted glass)
  vec2 rippleIso = vec2(0.0);
  float rippleSheen = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 rp = uRipples[i];
    float age = uWallTime - rp.z;
    if (rp.w > 0.0 && age >= 0.0 && age < 1.5) {
      vec2 rndc = vec2(rp.x, rp.y) * 2.0 - 1.0;
      vec3 rrd = normalize(uCamRight * (rndc.x * aspect * uTanHalfFov) + uCamUp * (rndc.y * uTanHalfFov) + uCamFwd);
      vec3 rpHit = uCamPos + rrd * (dot(-uCamPos, uBoardNormal) / min(dot(rrd, uBoardNormal), -0.05));
      vec2 rpBoard = vec2(dot(rpHit, uPlaneT), dot(rpHit, uPlaneB));
      vec2 d = localP - rpBoard;
      float dist = length(d);
      float radius = age * 0.72 + 0.02;
      float width = 0.05 + age * 0.03;
      float x = (dist - radius) / width;
      float env = exp(-x * x) * exp(-age * 2.2) * smoothstep(0.0, 0.05, age);
      float wave = sin(x * 4.4) * env;
      rippleIso += (d / max(dist, 0.001)) * wave * rp.w;
      rippleSheen += env * (0.4 + 0.6 * max(0.0, cos(x * 4.4))) * rp.w;
    }
  }

  float dprScale = max(1.0, uResolution.x / max(uCssWidth, 1.0));
  vec2 microG = frostGrad(localP * (uCssWidth / max(worldW, 1e-4)) / (4.3 * dprScale));

  // Lumen's proven rounded-dome refraction offset (user-approved lens material), oriented with board tangent
  vec2 refrIso = (rawN + microG * 0.026 + rippleIso * 0.6) * uRefraction * 0.052 * 3.65;
  vec2 tanScreen = vec2(dot(uPlaneT, uCamRight), dot(uPlaneT, uCamUp));
  vec2 tDir = tanScreen / max(length(tanScreen), 1e-4);
  vec2 bDir = vec2(-tDir.y, tDir.x);
  // Rotate local offset slightly with board roll/tilt while preserving aspect-corrected lens refraction feel
  float rollAng = atan(tDir.y, tDir.x) * 0.85;
  mat2 rotM = mat2(cos(rollAng), sin(rollAng), -sin(rollAng), cos(rollAng));
  vec2 refrLocalRot = rotM * refrIso;
  vec2 refrUV = vec2(refrLocalRot.x, refrLocalRot.y / aspect);

  // Background sampled at depth plane behind glass -> true 3D parallax when board tilts or camera moves
  vec3 bgHit = uCamPos + rd * ((uBgPlaneZ - uCamPos.z) / min(rd.z, -0.2));
  vec2 bgScreenUV = bgHit.xy / uBgSpan + 0.5;
  vec2 drift = vec2(sin(uTime * 0.23) * 0.0028, cos(uTime * 0.19) * 0.0024);
  vec2 baseBgUV = (bgScreenUV + drift) * uBgScale + uBgOffset;
  vec2 bgOffsetUV = refrUV * uBgScale;

  float frostClamped = clamp(uFrost, 0.0, 1.0);

  // Bubbles behind glass: lens shift feeds into background textureLod lookup so bubbles inherit real pebble refraction & frost blur
  float bRimAcc = 0.0;
  float bShadeAcc = 0.0;
  // Large creatures/bubbles use gentle refraction (0.22) so pebble lenses shimmer over silhouettes
  // without slicing a distant whale/fish into disconnected pebble fragments.
  vec2 wp = (bgScreenUV + drift + bgOffsetUV * 0.22 - 0.5) * vec2(aspect, 1.0);
  if (uBubbleAmt > 0.004) {
    float edgeS = mix(0.0008, 0.0055, frostClamped);
    vec4 b1 = bubbleLayer(wp, 15.0, 0.085, 0.52, 1.7, uTime, edgeS);
    vec4 b2 = bubbleLayer(wp, 6.8, 0.036, 0.42, 5.3, uTime, edgeS);
    vec2 lensWorld = b1.xy + b2.xy * 1.25;
    bgOffsetUV += vec2(lensWorld.x / aspect, lensWorld.y) * uBgScale * uBubbleAmt * 0.5;
    bRimAcc = b1.z + b2.z * 0.95;
    bShadeAcc = b1.w + b2.w * 1.1;
  }

  float lod = mix(0.28, 3.4, pow(frostClamped, 1.35));

  vec3 sceneCol;
  if (uMix >= 0.999) {
    sceneCol = sampleLayer(uToTex, baseBgUV, bgOffsetUV, lod);
  } else {
    vec3 colA = sampleLayer(uFromTex, baseBgUV, bgOffsetUV, lod);
    vec3 colB = sampleLayer(uToTex, baseBgUV, bgOffsetUV, lod);
    sceneCol = mix(colA, colB, uMix);
  }

  // Bubble rims & interior volume (silver mercury sheen underwater, warmer dew in bright scenes)
  if (uBubbleAmt > 0.004) {
    vec3 bubbleSilver = mix(vec3(0.94, 0.90, 0.76), vec3(0.68, 0.84, 0.95), clamp(uWhaleAmt, 0.0, 1.0));
    sceneCol *= (1.0 - bShadeAcc * uBubbleAmt);
    sceneCol += bubbleSilver * bRimAcc * 0.42 * uBubbleAmt;
  }

  // Marine life only in scene 03 月汐墨潮: moonbeams, distant & near humpback whales, and fish schools
  if (uWhaleAmt > 0.004) {
    float wAmt = clamp(uWhaleAmt, 0.0, 1.0);
    float wSpan = aspect + 1.3;
    float wSoftBase = mix(0.0034, 0.0115, frostClamped);

    // Very soft moonlight shafts (bounded additive, never milky white)
    float bm1 = max(0.0, sin(wp.x * 13.0 + wp.y * 5.5 - uTime * 0.12));
    float b1_2 = bm1 * bm1, b1_4 = b1_2 * b1_2;
    float bm2 = max(0.0, sin(wp.x * 21.0 + wp.y * 8.0 + 1.7 - uTime * 0.08));
    float b2_2 = bm2 * bm2, b2_4 = b2_2 * b2_2;
    float beam = b1_4 * b1_4 + 0.6 * (b2_4 * b2_4) * b2_2;
    sceneCol += vec3(0.34, 0.56, 0.62) * beam * 0.028 * smoothstep(-0.35, 0.45, wp.y) * wAmt;

    // Far whale (smaller, softer, fainter, heading left across moon glow; staggered period so a whale is nearly always present)
    {
      float dir = -1.0;
      float len = 0.32;
      vec2 wc = vec2((fract(uTime * 0.0145 + 0.33) - 0.5) * wSpan, 0.155 + sin(uTime * 0.09 + 2.0) * 0.020);
      vec2 lp = vec2((wp.x - wc.x) * (-dir) / len, (wp.y - wc.y) / len);
      if (abs(lp.x) < 0.68 && abs(lp.y) < 0.34) {
        float dS = whaleBodySDF(lp, uTime + 6.0) * len;
        float soft = wSoftBase + 0.004;
        float m = smoothstep(soft, -soft, dS) * wAmt;
        sceneCol *= mix(1.0, 0.40, m * 0.78);
        sceneCol = mix(sceneCol, vec3(0.03, 0.075, 0.10), m * 0.22);
      }
    }

    // Near hero whale (large, graceful, swimming right; initial position clear of left-side hero text)
    {
      float dir = 1.0;
      float len = 0.50;
      vec2 wc = vec2((fract(uTime * 0.020 + 0.48) - 0.5) * wSpan, -0.05 + sin(uTime * 0.11) * 0.022);
      vec2 lp = vec2((wp.x - wc.x) * (-dir) / len, (wp.y - wc.y) / len);
      if (abs(lp.x) < 0.68 && abs(lp.y) < 0.34) {
        float dS = whaleBodySDF(lp, uTime) * len;
        float soft = wSoftBase;
        float m = smoothstep(soft, -soft, dS) * wAmt;
        sceneCol *= mix(1.0, 0.32, m * 0.88);
        sceneCol = mix(sceneCol, vec3(0.016, 0.042, 0.068), m * 0.22);
        float backGlow = smoothstep(-0.03, 0.06, lp.y) * smoothstep(soft, -soft, dS)
                       * exp(dS / (0.012 * len + soft)) * 0.08;
        sceneCol += vec3(0.40, 0.58, 0.66) * backGlow * wAmt;
      }
    }

    // Fish school A (loose shoal, 10 fish with triangular tails, swimming right in moonlit mid-water on open right side)
    {
      float dir = 1.0;
      vec2 anchor = vec2((fract(uTime * 0.018 + 0.52) - 0.5) * wSpan, 0.045 + sin(uTime * 0.14) * 0.016);
      float fishAcc = 0.0;
      for (int i = 0; i < 10; i++) {
        float fi = float(i);
        vec4 fh = hash4b(vec2(fi * 3.17 + 1.3, 7.7));
        vec2 fp = anchor + vec2((fh.x - 0.5) * 0.52, (fh.y - 0.5) * 0.16);
        fp.y += sin(uTime * 1.2 + fi * 1.7) * 0.008;
        float flen = 0.042 + fh.z * 0.020;
        vec2 lp = (wp - fp) / flen;
        if (abs(lp.x) < 0.85 && abs(lp.y) < 0.38) {
          float wag = sin(uTime * 7.5 + fi * 2.1) * 0.9;
          float d = fishSDF(lp, wag) * flen;
          fishAcc = max(fishAcc, smoothstep(wSoftBase * 0.6, -wSoftBase * 0.6, d));
        }
      }
      sceneCol *= (1.0 - fishAcc * 0.66 * wAmt);
      sceneCol = mix(sceneCol, vec3(0.03, 0.07, 0.095), fishAcc * 0.16 * wAmt);
    }

    // Fish school B (farther shoal, smaller & fainter, swimming left higher up)
    {
      float dir = -1.0;
      vec2 anchor = vec2((fract(uTime * 0.0135 + 0.25) - 0.5) * wSpan, 0.06 + cos(uTime * 0.12) * 0.016);
      float fishAcc = 0.0;
      for (int i = 0; i < 7; i++) {
        float fi = float(i);
        vec4 fh = hash4b(vec2(fi * 5.71 + 4.2, 2.9));
        vec2 fp = anchor + vec2((fh.x - 0.5) * 0.44, (fh.y - 0.5) * 0.14);
        float flen = 0.026 + fh.z * 0.012;
        vec2 lp = vec2((wp.x - fp.x) * dir, (wp.y - fp.y)) / flen;
        if (abs(lp.x) < 0.85 && abs(lp.y) < 0.38) {
          float wag = sin(uTime * 8.5 + fi * 2.6) * 0.9;
          float d = fishSDF(lp, wag) * flen;
          fishAcc = max(fishAcc, smoothstep(wSoftBase * 0.75, -wSoftBase * 0.75, d));
        }
      }
      sceneCol *= (1.0 - fishAcc * 0.38 * wAmt);
    }
  }

  float sceneLum = dot(sceneCol, vec3(0.2126, 0.7152, 0.0722));
  sceneCol = mix(vec3(sceneLum), sceneCol, 1.12);
  vec2 keyDir = normalize(vec2(-0.62, 0.78));
  sceneCol *= 1.0 + dot(N.xy, keyDir) * 0.18;

  // 2. FIXED LIGHT BEHIND CAMERA: half-vector reflection geometry (L fixed in world space, NEVER cursor-driven)
  vec3 Lvec = uLightWorldPos - hitP;
  vec3 L = normalize(Lvec);
  vec3 V = normalize(uCamPos - hitP);
  vec3 H = normalize(L + V);

  // Macro board normal (glass plane normal + very subtle hand-blown waviness)
  vec3 Nmacro = normalize(uBoardNormal + (uPlaneT * microG.x + uPlaneB * microG.y) * 0.012);
  float ndhMacro = max(dot(Nmacro, H), 0.0);

  // Softbox reflection alignment in board tangent frame -> elongated satin light band, not a round blob
  vec3 dH = H - Nmacro * ndhMacro;
  float hTx = dot(dH, uPlaneT);
  float hTy = dot(dH, uPlaneB);
  // Normalize horizontal half-vector spread relative to visible board width so portrait gets same proportional band
  float boardWorldW = 2.0 * length(uCamPos - hitP) * uTanHalfFov * uAspect;
  float hxNorm = hTx * (3.2 / max(boardWorldW, 0.4));
  float hyNorm = hTy * (1.9 / max(boardWorldW / uAspect, 0.3));
  float r2 = (hxNorm * hxNorm) / (0.30 * 0.30) + (hyNorm * hyNorm) / (0.28 * 0.28);
  float sheenMain = exp(-r2 * 1.05);
  float sheenCore = exp(-r2 * 3.6);
  float bandMask = exp(-r2 * 0.75);

  // Micro-pebble frosted glints ONLY inside the fixed-light reflection band (zero random salt noise)
  vec3 Ng = normalize(N + vec3(microG * 0.20, 0.0));
  float ndhMicro = max(dot(Ng, H), 0.0);
  float sharpness = mix(320.0, 120.0, roughRand);
  float glint = pow(ndhMicro, sharpness) * (0.35 + 0.65 * smoothstep(0.05, 0.9, 1.0 - roughRand)) * bandMask;

  // Schlick Fresnel grazing sheen (glass tilted away from camera naturally reflects more ambient light)
  float cosNV = clamp(dot(uBoardNormal, V), 0.0, 1.0);
  float omC = 1.0 - cosNV; float om2 = omC * omC;
  float fresnel = 0.04 + 0.96 * om2 * om2 * omC;

  vec3 warmSun = vec3(1.0, 0.95, 0.82);
  // Bounded additive reflection energy (NO mix-to-white milk veil!)
  float sheenEnergy = (sheenMain * 0.17 + sheenCore * 0.10 + glint * 0.24 + fresnel * sheenMain * 0.14) * uSpecular;
  vec3 specAdd = warmSun * sheenEnergy + vec3(0.03, 0.045, 0.03) * fresnel * uSpecular;

  // Hue/saturation-preserving soft-shoulder tone curve (bright areas glow warm, never bleach to grey-white)
  vec3 lin = max(sceneCol, vec3(0.0)) * 1.26 + specAdd;
  float peak = max(lin.r, max(lin.g, lin.b));
  float shoulder = peak > 0.55 ? 0.55 + (1.0 - exp(-(peak - 0.55) * 2.4)) * 0.42 : peak;
  lin *= shoulder / max(peak, 1e-5);
  vec3 srgb = linearToSrgb(lin);
  srgb = mix(srgb, smoothstep(0.0, 1.0, srgb), 0.22);

  // 3. Interlayer wire grid anchored on 3D board plane -> real perspective convergence + derivative AA
  vec2 gridWarp = rawN * (uRefraction * 0.0045) + rippleIso * 0.004;
  vec2 gridLocal = localP + gridWarp;
  vec2 gp = gridLocal / max(uGridWorldPitch, 1e-5);
  vec2 fw = max(fwidth(gp), vec2(1e-4));
  vec2 dPx = abs(fract(gp - 0.5) - 0.5) / fw;
  float line = 1.0 - smoothstep(0.40, 1.32, min(dPx.x, dPx.y));
  line *= 1.0 - smoothstep(0.24, 0.46, max(fw.x, fw.y));

  float lum = dot(srgb, vec3(0.299, 0.587, 0.114));
  float glareFade = 1.0 - smoothstep(0.55, 0.95, lum) * 0.50;
  float wireShade = 0.92 + 0.2 * clamp(dot(N.xy, vec2(-0.4, 0.6)), -1.0, 1.0);
  vec3 gridColor = vec3(0.90, 0.95, 0.82);
  float gridAlpha = line * uGrid * 0.46 * glareFade * wireShade;
  srgb = mix(srgb, gridColor, clamp(gridAlpha, 0.0, 0.55));
  srgb += gridColor * line * uGrid * 0.02 * (1.0 - lum) * glareFade;

  srgb += warmSun * rippleSheen * 0.04 * uSpecular;

  vec2 vc = (vUv - 0.5) * vec2(aspect / 1.6, 1.0);
  float vig = smoothstep(0.25, 0.98, length(vc));
  srgb *= 1.0 - vig * uVignette * 0.52;

  float dither = hashN(gl_FragCoord.xy) - 0.5;
  srgb += dither * 0.003;

  fragColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
}
`;function F(c){return Math.min(1,Math.max(0,c))}function Ue(c,g){const w={...c};if(!g||typeof g!="object")return w;for(const P of Object.keys(Re)){if(g[P]===void 0||g[P]===null)continue;const U=Number(g[P]);if(!Number.isFinite(U))continue;const[N,y]=Re[P];w[P]=Math.min(y,Math.max(N,U))}return w}function _t(c){const g=new Mt(c),w=Math.round(F(g.r)*255),P=Math.round(F(g.g)*255),U=Math.round(F(g.b)*255),N=new Uint8Array(64);for(let L=0;L<16;L++)N[L*4]=w,N[L*4+1]=P,N[L*4+2]=U,N[L*4+3]=255;const y=new ze(N,4,4,ke);return y.colorSpace=ue,y.generateMipmaps=!1,y.minFilter=E,y.magFilter=E,y.needsUpdate=!0,y}async function Et({canvas:c,container:g,sceneUrls:w=[],normalMapUrl:P,initialScene:U=0,initialParams:N={},quality:y={},reducedMotion:L=!1}){if(!c)throw new Error("createGlassStage: canvas is required");const i=Ue(At,N),l={...Bt,...y||{}};l.dprMax=Number.isFinite(Number(l.dprMax))?Math.max(.5,Number(l.dprMax)):1.75,l.renderScale=Number.isFinite(Number(l.renderScale))?Math.max(.2,Math.min(2,Number(l.renderScale))):1,l.chromatic=l.chromatic!==!1,l.onDemand=!!l.onDemand,l.ambient=l.ambient!==!1;let z=!1,k=!!L,d=!1,S=!1,b=0,p=!0,ae=0,re=60,H=0,V=performance.now();const He=performance.now(),ne=()=>(performance.now()-He)/1e3,m=new mt({canvas:c,antialias:!1,alpha:!1,powerPreference:"high-performance",depth:!1,stencil:!1}),h=m.getContext();h.pixelStorei(h.UNPACK_FLIP_Y_WEBGL,!1),h.pixelStorei(h.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),m.setPixelRatio(1),m.outputColorSpace=ue,m.toneMapping=vt,m.setClearColor(725004,1);const G=(()=>{try{const e=h.getExtension("WEBGL_debug_renderer_info"),a=e?String(h.getParameter(e.UNMASKED_RENDERER_WEBGL)||""):"";return/swiftshader|llvmpipe|softpipe|software/i.test(a)}catch{return!1}})(),M=[],Ge=4;function Ie(){if(!(!G||M.length===0||!m.capabilities.isWebGL2||S))for(let e=M.length-1;e>=0;e--){const a=M[e];h.clientWaitSync(a,0,0)!==h.TIMEOUT_EXPIRED&&(h.deleteSync(a),M.splice(e,1))}}c.style.width="100%",c.style.height="100%",c.style.display="block";const fe=new pt,Ve=new ht(-1,1,1,-1,0,1),q=new gt;q.setAttribute("position",new Fe([-1,-1,0,3,-1,0,-1,3,0],3)),q.setAttribute("uv",new Fe([0,0,2,0,0,2],2));const de=new bt,qe=[2768164,5914156,1584177],O=[0,1,2].map(e=>_t(qe[e%3])),Y=w.map(()=>null);function Oe(e){return e.colorSpace=ue,e.generateMipmaps=!0,e.minFilter=Tt,e.magFilter=E,e.wrapS=Ne,e.wrapT=Ne,e.anisotropy=1,e.needsUpdate=!0,e}function Ye(e){return e?new Promise(a=>{de.load(e,r=>a(r),void 0,()=>a(null))}):Promise.resolve(null)}function me(e,a){return a?new Promise(r=>{de.load(a,n=>{if(d){n.dispose(),r(null);return}Oe(n),Y[e]=n,r(n)},void 0,()=>r(null))}):Promise.resolve(null)}const R=Math.min(Math.max(0,Math.floor(Number(U)||0)),Math.max(0,w.length-1)),[T,Dt]=await Promise.all([Ye(P),me(R,w[R])]);T&&(T.colorSpace=xt,T.wrapS=Pe,T.wrapT=Pe,T.generateMipmaps=!1,T.minFilter=E,T.magFilter=E,T.needsUpdate=!0);let _=null;T||(_=new ze(new Uint8Array([128,128,255,128]),1,1,ke),_.generateMipmaps=!1,_.minFilter=E,_.magFilter=E,_.needsUpdate=!0);const ve=T||_,le=e=>Y[e]||O[e%O.length]||O[0],o={uFromTex:{value:le(R)},uToTex:{value:le(R)},uNormalMap:{value:ve},uMix:{value:1},uResolution:{value:new ee(1,1)},uAspect:{value:1.6},uCssWidth:{value:1440},uCssHeight:{value:900},uBgScale:{value:new ee(1,1)},uBgOffset:{value:new ee(0,0)},uFrost:{value:i.frost},uRefraction:{value:i.refraction},uScale:{value:i.scale},uDispersion:{value:i.dispersion},uChromatic:{value:l.chromatic?1:0},uSpecular:{value:i.specular},uGrid:{value:i.grid},uGridWorldPitch:{value:.05},uLightFollow:{value:i.lightFollow},uVignette:{value:i.vignette},uTime:{value:0},uWallTime:{value:0},uCamPos:{value:new B(0,0,te)},uCamRight:{value:new B(1,0,0)},uCamUp:{value:new B(0,1,0)},uCamFwd:{value:new B(0,0,-1)},uTanHalfFov:{value:oe},uPlaneT:{value:new B(1,0,0)},uPlaneB:{value:new B(0,1,0)},uBoardNormal:{value:new B(0,0,1)},uLightWorldPos:{value:new B(...Nt)},uBgPlaneZ:{value:We},uBgSpan:{value:new ee(5.6,3.52)},uBubbleAmt:{value:.85},uWhaleAmt:{value:0},uPaused:{value:0},uRipples:{value:[new Q(0,0,-100,0),new Q(0,0,-100,0),new Q(0,0,-100,0),new Q(0,0,-100,0)]}},pe=new wt({uniforms:o,vertexShader:Lt,fragmentShader:Rt,glslVersion:yt,depthTest:!1,depthWrite:!1,transparent:!1}),he=new St(q,pe);he.frustumCulled=!1,fe.add(he);let I=R,X=R;const s={active:!1,elapsed:0,target:R},ge=[.85,.58,1],Xe=.215,je=.3,ie=.145,se=-.235,t={x:ie,y:se,vx:0,vy:0,tx:ie,ty:se,px:.5,py:.5,mode:"default",settled:!0};function Ze(){if(t.mode==="front"){t.tx=0,t.ty=0;return}if(t.mode==="default"){const n=.55+.45*i.lightFollow;t.tx=ie*n,t.ty=se*n;return}const e=(t.px-.5)*2,a=(t.py-.5)*2,r=.08+.92*i.lightFollow;t.tx=-a*Xe*r,t.ty=e*je*r}function Ke(e){if(Ze(),k){t.x=t.tx,t.y=t.ty,t.vx=0,t.vy=0,t.settled=!0;return}if(t.settled)return;const a=z?130:66,r=z?22:14.2,n=Math.max(1,Math.ceil(e/.008)),f=e/n;for(let A=0;A<n;A++)t.vx+=((t.tx-t.x)*a-t.vx*r)*f,t.vy+=((t.ty-t.y)*a-t.vy*r)*f,t.x+=t.vx*f,t.y+=t.vy*f;const u=Math.hypot(t.tx-t.x,t.ty-t.y),v=Math.hypot(t.vx,t.vy);u<12e-5&&v<.0012&&(t.x=t.tx,t.y=t.ty,t.vx=0,t.vy=0,t.settled=!0)}const be=new Ct(0,0,Ee,"YXZ"),j=new Le,Z=new Le,xe=new B,Je=new B(0,1,0);function $e(e,a){const r=a?Math.cos(e*.29)*.018:0,n=a?Math.sin(e*.37)*.024:0,f=t.x+r,u=t.y+n;be.set(f,u,Ee,"YXZ"),j.makeRotationFromEuler(be),o.uPlaneT.value.setFromMatrixColumn(j,0).normalize(),o.uPlaneB.value.setFromMatrixColumn(j,1).normalize(),o.uBoardNormal.value.setFromMatrixColumn(j,2).normalize(),o.uCamPos.value.set(u*.85,-f*.68,te),xe.set(-u*.14,f*.1,0),Z.lookAt(o.uCamPos.value,xe,Je),o.uCamRight.value.setFromMatrixColumn(Z,0).normalize(),o.uCamUp.value.setFromMatrixColumn(Z,1).normalize(),o.uCamFwd.value.setFromMatrixColumn(Z,2).negate().normalize()}function Qe(e){const a=o.uRipples.value;for(let r=0;r<4;r++){const n=a[r];if(n.w>0&&e-n.z<Pt)return!0}return!1}function et(){return!d&&!S&&!z&&!k&&!l.onDemand}function tt(e=ne()){return p||!t.settled||s.active||Qe(e)}function we(e,a=!1){if(d||S)return;const r=Math.max(0,(e-V)/1e3),n=Math.min(.05,r);if(V=e,H>0&&e-H<120&&r>0){const D=Math.min(240,1/r);re+=(D-re)*.1}H=a?0:e;const f=!z&&!k&&l.ambient;f&&(ae+=n),Ke(n);let u=0;if(s.active){s.elapsed+=n;const D=Math.min(1,s.elapsed/Ft),$=1-Math.pow(1-D,3)*.65-(1-D)*.35;o.uMix.value=F($),u=Math.sin(Math.PI*D)*.08,D>=1&&(s.active=!1,o.uFromTex.value=o.uToTex.value,o.uMix.value=1,X=s.target,u=0)}const v=s.active?F(o.uMix.value):1,A=s.active?X:s.target,W=ge[A]??.8,Te=ge[s.target]??.8;if(o.uBubbleAmt.value=W*(1-v)+Te*v,o.uWhaleAmt.value=(A===2?1-v:0)+(s.target===2?v:0),$e(ae,f),o.uTime.value=ae,o.uWallTime.value=ne(),o.uPaused.value=z?1:0,o.uFrost.value=F(i.frost+u),o.uRefraction.value=i.refraction,o.uScale.value=i.scale,o.uDispersion.value=i.dispersion,o.uChromatic.value=l.chromatic&&i.dispersion>.001?1:0,o.uSpecular.value=i.specular,o.uGrid.value=i.grid,o.uLightFollow.value=i.lightFollow,o.uVignette.value=i.vignette,Ie(),!a&&M.length>=Ge){x();return}m.render(fe,Ve),G&&m.capabilities.isWebGL2&&!S&&(M.push(h.fenceSync(h.SYNC_GPU_COMMANDS_COMPLETE,0)),h.flush()),p=!1}function ot(e){b=0,!(d||S||document.hidden)&&(we(e,!1),x())}function x(){d||S||document.hidden||b||!et()&&!tt()||(b=requestAnimationFrame(ot))}function C(){if(d||S)return;const e=performance.now();we(e,!0),x()}function K(){if(d)return;const e=g||c.parentElement||document.documentElement,a=Math.max(1,e.clientWidth||window.innerWidth||1),r=Math.max(1,e.clientHeight||window.innerHeight||1),n=Math.min(window.devicePixelRatio||1,l.dprMax),f=l.renderScale*(G?.68:1);let u=Math.max(1,Math.round(a*n*f)),v=Math.max(1,Math.round(r*n*f));const A=u*v;if(A>De){const Be=Math.sqrt(De/A);u=Math.max(1,Math.floor(u*Be)),v=Math.max(1,Math.floor(v*Be))}m.setPixelRatio(1),m.setSize(u,v,!1),c.style.width="100%",c.style.height="100%";const W=a/r;o.uResolution.value.set(u,v),o.uAspect.value=W,o.uCssWidth.value=a,o.uCssHeight.value=r;const D=2*te*oe*W;o.uGridWorldPitch.value=Math.max(.0162,(a<768?20:15)/a)*D;const $=te-We;o.uBgSpan.value.set(2*$*oe*W,2*$*oe);const Ce=Math.min(1,W/_e),Ae=Math.min(1,_e/W);o.uBgScale.value.set(Ce,Ae),o.uBgOffset.value.set((1-Ce)*.5,(1-Ae)*.5),p=!0,C()}function at(e){if(d)return;const a=Math.max(1,w.length),r=Number(e);if(!Number.isFinite(r))return;const n=Math.min(a-1,Math.max(0,Math.floor(r)));if(!s.active&&n===I){C();return}s.active?(o.uMix.value>=.5&&(X=s.target),o.uFromTex.value=o.uMix.value<.5?o.uFromTex.value:o.uToTex.value):(X=I,o.uFromTex.value=o.uToTex.value),o.uToTex.value=le(n),o.uMix.value=0,s.active=!0,s.elapsed=0,s.target=n,I=n,p=!0,C(),x()}function rt(e){d||(Object.assign(i,Ue(i,e)),p=!0,C(),x())}function nt(){return{...i}}function lt(e){if(!(d||!e||typeof e!="object")){if(e.dprMax!==void 0&&Number.isFinite(Number(e.dprMax))&&(l.dprMax=Math.max(.5,Number(e.dprMax))),e.renderScale!==void 0&&Number.isFinite(Number(e.renderScale))&&(l.renderScale=Math.max(.2,Math.min(2,Number(e.renderScale)))),e.chromatic!==void 0&&(l.chromatic=!!e.chromatic),e.onDemand!==void 0&&(l.onDemand=!!e.onDemand),e.ambient!==void 0&&(l.ambient=!!e.ambient),e.tier!==void 0&&(l.tier=e.tier),e.reducedMotion!==void 0){const a=!!e.reducedMotion;a!==k&&(k=a,t.settled=!1,p=!0)}K(),H=0,p=!0,x()}}function it(e){d||(z=!!e,p=!0,C(),x())}function st(e,a){if(d)return;const r=Number(e),n=Number(a);if(!Number.isFinite(r)||!Number.isFinite(n))return;const f=F(r*.5+.5),u=F(n*.5+.5),v=t.mode!=="tracking";t.mode="tracking",(v||Math.abs(f-t.px)>1e-5||Math.abs(u-t.py)>1e-5)&&(t.px=f,t.py=u,t.settled=!1,p=!0,x())}function ct(){d||t.mode!=="front"&&(t.mode="front",t.settled=!1,p=!0,x())}let ce=0;function ut(e,a){if(d)return;const r=Number(e),n=Number(a);if(!Number.isFinite(r)||!Number.isFinite(n))return;const f=F(r*.5+.5),u=F(n*.5+.5),v=ce;ce=(ce+1)%4;const A=k?.45:1;o.uRipples.value[v].set(f,u,ne(),A),p=!0,C(),x()}function ft(){return{mode:m.capabilities.isWebGL2?"webgl2":"webgl",drawCalls:m.info.render.calls,triangles:m.info.render.triangles,textures:m.info.memory.textures,programs:m.info.programs?m.info.programs.length:0,dpr:window.devicePixelRatio||1,renderScale:Math.round(l.renderScale*(G?.68:1)*1e3)/1e3,tier:S?"fallback":l.tier||(l.onDemand?"low":"high"),fps:Math.round(re*10)/10,width:c.width,height:c.height,tiltX:Math.round(t.x*1e4)/1e4,tiltY:Math.round(t.y*1e4)/1e4,pointerMode:t.mode,bubbleAmt:Math.round(o.uBubbleAmt.value*1e3)/1e3,whaleAmt:Math.round(o.uWhaleAmt.value*1e3)/1e3,lightWorldPos:o.uLightWorldPos.value.toArray()}}function ye(){document.hidden?(b&&cancelAnimationFrame(b),b=0,H=0):(V=performance.now(),H=0,p=!0,x())}function Se(e){e.preventDefault(),S=!0,b&&cancelAnimationFrame(b),b=0}function Me(){S=!1;for(const e of M)h.deleteSync(e);M.length=0,V=performance.now(),p=!0,C(),x()}document.addEventListener("visibilitychange",ye),c.addEventListener("webglcontextlost",Se,!1),c.addEventListener("webglcontextrestored",Me,!1);let J=null;typeof ResizeObserver<"u"&&g&&(J=new ResizeObserver(()=>{d||K()}),J.observe(g)),w.map((e,a)=>a===R?Promise.resolve(Y[a]):me(a,e).then(r=>(r&&!d&&(s.target===a&&o.uToTex.value!==r&&(s.active||I===a)?(o.uToTex.value=r,s.active||(o.uFromTex.value=r,o.uMix.value=1),p=!0,C()):I===a&&!s.active&&(o.uToTex.value=r,o.uFromTex.value=r,p=!0,C())),r))),K();function dt(){if(d)return;if(d=!0,G){for(const a of M)try{h.deleteSync(a)}catch{}M.length=0}b&&cancelAnimationFrame(b),b=0,document.removeEventListener("visibilitychange",ye),c.removeEventListener("webglcontextlost",Se,!1),c.removeEventListener("webglcontextrestored",Me,!1),J&&J.disconnect(),q.dispose(),pe.dispose();for(const a of Y)a&&a.dispose();for(const a of O)a.dispose();ve.dispose(),_&&_.dispose();const e=m.getContext();e&&(e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!1),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1)),m.dispose()}return{setScene:at,setParams:rt,getParams:nt,setQuality:lt,setPaused:it,setPointer:st,setPointerOutside:ct,pulse:ut,resize:K,renderOnce:C,getStats:ft,destroy:dt}}export{Et as createGlassStage};
