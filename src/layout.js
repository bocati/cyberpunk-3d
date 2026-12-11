// Deterministic street layout shared by every scene module.
// Coordinate system: street runs along Z. Camera stands near z=+26 looking toward -Z.
// Buildings sit on both sides with their street-facing facade at x = +/-12.
// Road spans x in [-7.5, 7.5], sidewalks to +/-12. Y is up, ground at y=0.

export const LAYOUT = {
  road: { minX: -7.5, maxX: 7.5, zStart: 56, zEnd: -132 },
  sidewalk: { inner: 7.5, outer: 12, height: 0.18 },
  facadeX: 12,
  crossStreetZ: -132,
  endWall: { z: -132, height: 58, width: 90 },
  backWallZ: 56,
  // z = center of the building along the street, w = its width along z, d = depth along x.
  buildings: [
    { id: 'r01', side: 'R', z: 34,  w: 16, d: 12, h: 24, tint: 0x10141f, shop: { glow: 0x22e6ff } },
    { id: 'r02', side: 'R', z: 16,  w: 14, d: 14, h: 36, tint: 0x141020, shop: { glow: 0xff2e88 } },
    { id: 'r03', side: 'R', z: 0,   w: 12, d: 10, h: 19, tint: 0x0d121b, shop: { glow: 0xffb43d } },
    { id: 'r04', side: 'R', z: -16, w: 16, d: 16, h: 30, tint: 0x121018, shop: { glow: 0x8d4bff } },
    { id: 'r05', side: 'R', z: -36, w: 18, d: 18, h: 42, tint: 0x0b111a, shop: { glow: 0x22e6ff } },
    { id: 'r06', side: 'R', z: -58, w: 18, d: 14, h: 25, tint: 0x14121d, shop: { glow: 0x7dffb0 } },
    { id: 'r07', side: 'R', z: -78, w: 14, d: 16, h: 38, tint: 0x0e1019, shop: { glow: 0xff2e88 } },
    { id: 'r08', side: 'R', z: -95, w: 18, d: 12, h: 21, tint: 0x13141f, shop: { glow: 0xffb43d } },
    { id: 'r09', side: 'R', z: -114, w: 16, d: 20, h: 48, tint: 0x0c101b, shop: { glow: 0x22e6ff } },

    { id: 'l01', side: 'L', z: 38,  w: 18, d: 14, h: 29, tint: 0x0f1220, shop: { glow: 0xff2e88 } },
    { id: 'l02', side: 'L', z: 18,  w: 18, d: 12, h: 17, tint: 0x111420, shop: { glow: 0xffb43d } },
    { id: 'l03', side: 'L', z: 0,   w: 12, d: 18, h: 40, tint: 0x0c0f19, shop: { glow: 0x8d4bff } },
    { id: 'l04', side: 'L', z: -20, w: 20, d: 16, h: 23, tint: 0x12131e, shop: { glow: 0x22e6ff } },
    { id: 'l05', side: 'L', z: -42, w: 16, d: 12, h: 32, tint: 0x101320, shop: { glow: 0x7dffb0 } },
    { id: 'l06', side: 'L', z: -62, w: 18, d: 15, h: 27, tint: 0x0e111c, shop: { glow: 0xff2e88 } },
    { id: 'l07', side: 'L', z: -84, w: 15, d: 18, h: 46, tint: 0x0b0e18, shop: { glow: 0x22e6ff } },
    { id: 'l08', side: 'L', z: -103, w: 17, d: 12, h: 20, tint: 0x131420, shop: { glow: 0xffb43d } },
    { id: 'l09', side: 'L', z: -120, w: 12, d: 16, h: 34, tint: 0x0d101b, shop: { glow: 0x8d4bff } },
  ],
  // Large screens. rotY = 0 faces +Z (toward the camera), +/-PI/2 face along X.
  billboards: [
    { id: 'end',   pos: [0, 24, -131.4], rotY: 0, w: 30, h: 17, kind: 'megascreen' },
    { id: 'rBig',  pos: [11.92, 15, -10], rotY: -Math.PI / 2, w: 18, h: 10, kind: 'ad' },
    { id: 'lVert', pos: [-11.92, 15, 0], rotY: Math.PI / 2, w: 7, h: 12, kind: 'vertical' },
    { id: 'rBlade', pos: [10.3, 12, -60], rotY: 0, w: 6, h: 9, kind: 'blade' },
    { id: 'lSmall', pos: [-11.92, 10, -42], rotY: Math.PI / 2, w: 8, h: 1.6, kind: 'strip' },
  ],
  // Convenience anchors used by props / NPCs / weather.
  vendingX: 10.4,
  sidewalkZRange: [-128, 52],
};

export function facadeX(side) {
  return side === 'R' ? LAYOUT.facadeX : -LAYOUT.facadeX;
}

export function buildingCenterX(b) {
  return b.side === 'R' ? LAYOUT.facadeX + b.d / 2 : -LAYOUT.facadeX - b.d / 2;
}

// Rotation that makes a default +Z-facing plane look at the street from this side.
export function facadeRotY(side) {
  return side === 'R' ? -Math.PI / 2 : Math.PI / 2;
}
