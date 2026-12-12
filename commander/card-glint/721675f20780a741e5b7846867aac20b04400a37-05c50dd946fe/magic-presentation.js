import { ao as n, ap as r, aq as o } from "./face-editor-C_Ny7v1x.js";
import { ar as m, B as u, as as y, at as h, au as g, av as S, aw as T, ax as R, ay as C, G as E, H as A, az as P, aA as _, aB as M, aC as v, P as w, aD as L, aE as O, aF as x, l as F, aG as I, aH as G, aI as j, aJ as B, aK as k, aL as N, aM as D, aN as U, aO as z, aP as H, aQ as Y, aR as V, aS as K, I as W, C as q, J as $, k as J, K as X, aT as Q, E as Z, aU as aa, w as ea, aV as ta, x as sa, z as na, y as ra, aW as oa, aX as ia, aY as la, aZ as ca, a_ as da, a$ as fa, L as ba, j as pa, b0 as ma, q as ua, M as ya, N as ha, b1 as ga, b2 as Sa, O as Ta, b3 as Ra, Q as Ca, R as Ea, b4 as Aa, b5 as Pa, b6 as _a, b7 as Ma, b8 as va, o as wa, u as La, f as Oa, b9 as xa, ba as Fa, g as Ia, bb as Ga, bc as ja, bd as Ba, be as ka, bf as Na, T as Da, U as Ua, bg as za, h as Ha, bh as Ya, e as Va, bi as Ka, bj as Wa, c as qa, bk as $a, bl as Ja, bm as Xa, bn as Qa, V as Za, m as ae, bo as ee, bp as te, bq as se, br as ne, bs as re, bt as oe, bu as ie, bv as le, bw as ce, bx as de, by as fe, bz as be, bA as pe, bB as me, bC as ue, bD as ye, bE as he, bF as ge, bG as Se, p as Te, bH as Re, bI as Ce, bJ as Ee, bK as Ae, bL as Pe, bM as _e, bN as Me, W as ve, X as we, Y as Le, Z as Oe, _ as xe, $ as Fe, a0 as Ie, a1 as Ge, a2 as je, a3 as Be, a4 as ke, a5 as Ne, a6 as De, a7 as Ue, a8 as ze, a9 as He, aa as Ye, ab as Ve, ac as Ke, ad as We, ae as qe, bO as $e, bP as Je, bQ as Xe, bR as Qe, bS as Ze, af as at, bT as et, bU as tt, bV as st, bW as nt, bX as rt, ag as ot, bY as it, bZ as lt, b_ as ct, b$ as dt, c0 as ft, c1 as bt, c2 as pt, c3 as mt, c4 as ut, c5 as yt, c6 as ht, c7 as gt, ah as St, ai as Tt, c8 as Rt, c9 as Ct, ca as Et, cb as At, cc as Pt, cd as _t, ce as Mt, cf as vt, s as wt, cg as Lt, ch as Ot, ci as xt, cj as Ft, ck as It, cl as Gt, aj as jt, cm as Bt, ak as kt, al as Nt, cn as Dt, v as Ut, am as zt, co as Ht, an as Yt, cp as Vt } from "./face-editor-C_Ny7v1x.js";
import { s as Wt } from "./image-cover-eydiDlt9.js";
function c(a, e, t) {
  if (a.measureText(e).width <= t) return e;
  const s = [...e];
  for (; s.length && a.measureText(`${s.join("")}…`).width > t; ) s.pop();
  return s.length || a.measureText("…").width <= t ? `${s.join("")}…` : "";
}
const i = `@font-face {
  font-family: 'CardRenderer MTG Beleren';
  /* This file already contains bold outlines. Match both requested weights
     without a second, synthetic emboldening in Canvas2D (notably WebKit). */
  font-weight: 400 700;
  src: url('https://cdn.jsdelivr.net/gh/wingedsheep/mtg-card-renderer@b52888cda57a99b5b7dd47bc4fdfae47383a93f9/app/src/main/resources/static/card-rendering/assets/fonts/beleren-bold_P1.01.ttf')
    format('truetype');
  font-display: swap;
}
@font-face {
  font-family: 'CardRenderer MTG MPlantin';
  src: url('https://cdn.jsdelivr.net/gh/wingedsheep/mtg-card-renderer@b52888cda57a99b5b7dd47bc4fdfae47383a93f9/app/src/main/resources/static/card-rendering/assets/fonts/mplantin.woff')
    format('woff');
  font-display: swap;
}
@font-face {
  font-family: 'CardRenderer MTG MPlantin';
  /* The former MPlantin-Italic.ttf has overlapping SFNT tables and fails OTS. */
  src: url('https://cdn.jsdelivr.net/gh/Investigamer/cardconjurer@2fcddba8966156d484cedf54d8214996748dd5e1/fonts/mplantin-i.ttf')
    format('truetype');
  font-style: italic;
  font-display: swap;
}
@font-face {
  font-family: 'CardRenderer MTG Relay';
  src: url('https://cdn.jsdelivr.net/gh/wingedsheep/mtg-card-renderer@b52888cda57a99b5b7dd47bc4fdfae47383a93f9/app/src/main/resources/static/card-rendering/assets/fonts/relay-medium.ttf')
    format('truetype');
  font-display: swap;
}
@font-face {
  font-family: 'CardRenderer MTG Artist Credit';
  src: url('https://cdn.jsdelivr.net/gh/wingedsheep/mtg-card-renderer@b52888cda57a99b5b7dd47bc4fdfae47383a93f9/app/src/main/resources/static/card-rendering/assets/fonts/NDPMTG.ttf')
    format('truetype');
  font-display: swap;
}

/* Eighth Edition plate headers; fetched only when this family is prepared. */
@font-face {
  font-family: 'CardRenderer MTG Matrix';
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/fonts/matrix-b.ttf')
    format('truetype');
  font-style: normal;
  font-weight: 700;
  font-display: block;
}

/* Matrix small-caps has the lining numerals printed in the 2003 PT badge. */
@font-face {
  font-family: 'CardRenderer MTG Matrix Small Caps';
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/data/fonts/matrix-bsc.ttf')
    format('truetype');
  font-style: normal;
  font-weight: 700;
  font-display: block;
}

/* PLC's native P/T face: proportional 1 and a real variable-stat star. */
@font-face {
  font-family: 'CardRenderer MTG ModMatrix';
  src: url('https://raw.githubusercontent.com/MagicSetEditorPacks/Full-Magic-Pack/16f1d13bb7f5924613fc1ddc25da582beccfefb6/Magic%20-%20Fonts/ModMatrix.ttf')
    format('truetype');
  font-style: normal;
  font-weight: 700;
  font-display: block;
}

/* Chapter numerals from the pinned Saga layout's Plantin Semibold face. */
@font-face {
  font-family: 'CardRenderer MTG Chapter';
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/fonts/plantin-semibold.otf')
    format('opentype');
  font-weight: 550;
  font-display: block;
}

/* Regular Matrix is the type-line face on the 2003 split plates. */
@font-face {
  font-family: 'CardRenderer MTG Matrix';
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/fonts/matrix.ttf')
    format('truetype');
  font-style: normal;
  font-weight: 400;
  font-display: block;
}

/* Printed small caps and numerals for native Adventure artist and P/T lines. */
@font-face {
  font-family: 'CardRenderer MTG Beleren Small Caps';
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/data/fonts/beleren-bsc.ttf')
    format('truetype');
  font-style: normal;
  font-weight: 700;
  font-display: block;
}

/* M21 collector rows; prepared only for this measured footer profile. */
@font-face {
  font-family: 'CardRenderer MTG Gotham';
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/data/fonts/gotham-medium.ttf')
    format('truetype');
  font-display: block;
}

/* Beleren2016 includes the contextual descending n used by modern headings.
   Loaded only when a printing profile selects it; regular Beleren stays available. */
@font-face {
  font-family: 'CardRenderer MTG Beleren 2016';
  font-weight: 400 700;
  src: url('https://raw.githubusercontent.com/joshbirnholz/cardconjurer/33f2547137fe366b40e9e8dba4eb591af190fddf/fonts/beleren-b.ttf')
    format('truetype');
  font-display: block;
}

/* Future mana numerals use the real bold outlines, never browser faux bold. */
@font-face {
  font-family: 'CardRenderer MTG MPlantin Bold';
  src: url('https://raw.githubusercontent.com/MagicSetEditorPacks/Full-Magic-Pack/16f1d13bb7f5924613fc1ddc25da582beccfefb6/Magic%20-%20Fonts/mplanti1.ttf')
    format('truetype');
  font-style: normal;
  font-weight: 400;
  font-display: block;
}
`, d = [
  ...[...i.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(([, a]) => ({
    family: /font-family:\s*'([^']+)'/.exec(a)[1],
    url: /src:\s*url\('([^']+)'\)/.exec(a)[1],
    weight: /font-weight:\s*([^;]+)/.exec(a)?.[1]?.trim() ?? "400",
    style: /font-style:\s*([^;]+)/.exec(a)?.[1]?.trim() ?? "normal"
  })),
  ...n,
  r
];
function f(a, e, t) {
  return !a || ["forge", "glint"].includes(a.toLowerCase()) || o(a, e, t) ? "none" : {
    uncommon: "brightness(0) invert(.65)",
    rare: "brightness(0) invert(.62) sepia(.8) saturate(2) hue-rotate(5deg)",
    mythic: "brightness(0) invert(.48) sepia(1) saturate(4) hue-rotate(340deg)",
    special: "brightness(0) invert(.45) sepia(.5) saturate(2) hue-rotate(220deg)",
    bonus: "brightness(0) invert(.6) sepia(.8) saturate(2)"
  }[e ?? "common"] ?? "none";
}
export {
  m as ADVENTURE_RULE_BOUNDS,
  u as BATTLE_REVERSE_STATS,
  y as CLASS_LEVEL_ASSET,
  h as COLOR_INDICATOR_ROOT,
  g as DEFAULT_ART_BOUNDS,
  S as ETCHED_SET_MARK_PATH,
  T as FACE_CORNER_RADIUS,
  R as FACE_HEIGHT,
  C as FACE_LAYOUT_STYLE,
  E as FACE_RECTS,
  A as FACE_TEXT,
  P as FACE_WIDTH,
  _ as FLIP_PANEL_RECTS,
  M as LOCAL_CARD_SET_CODE,
  v as MSE_TEMPLATE_ROOT,
  w as PLAIN_SECURITY_STAMP,
  L as PLANESWALKER_COST_GEOMETRY,
  O as PLANESWALKER_RULE_GEOMETRY,
  x as POWER_TOUGHNESS_LAYOUT,
  F as PREPARE_SPELL_RECTS,
  I as RENDERER_COMPONENT_ROOT,
  G as RETRO_FONT,
  j as RETRO_ROOT,
  B as RETRO_SYMBOL_FONT,
  k as RETRO_WHITE,
  N as RULES_TYPOGRAPHY,
  D as SAGA_CHAPTER,
  U as SAGA_MARKER_GEOMETRY,
  z as SAGA_RECTS,
  H as SAGA_RULE_BOUNDS,
  Y as STANDARD_TEMPLATE_DEFAULTS,
  V as SYMBOL_ADJUSTMENT_VERSION,
  K as adjustedSymbolBounds,
  W as artPlacementSupport,
  q as artworkGeometry,
  $ as battleNativeRect,
  J as battlePhysicalRect,
  X as battleReverseStatsLayout,
  Q as canvasAssetUrls,
  Z as canvasAssetWidth,
  d as canvasFontAssets,
  aa as cardStock,
  ea as cardTextureKey,
  ta as cardTextureSize,
  sa as clearColorIndicatorBitmaps,
  na as clearEarlyHsbBitmaps,
  ra as clearHistoricalSymbolSources,
  oa as colorCalibrationCoverage,
  ia as colorGlyphTransform,
  la as colorIndicatorAssets,
  ca as colorIndicatorChangesPrinting,
  da as colorIndicatorComposite,
  fa as colorIndicatorKey,
  ba as colorIndicatorLayout,
  pa as colorIndicatorRegions,
  ma as componentAsset,
  ua as composeCardTexture,
  ya as composePrintingSelection,
  ha as createSetCalibrationCandidate,
  ga as croppedIllustration,
  Sa as decodeCanvasImage,
  Ta as describeSetCalibration,
  c as ellipsizedText,
  Ra as etchedSetLabel,
  Ca as exportSetCalibrationProfile,
  Ea as exportSetTitleCalibration,
  Aa as extraRuleAssets,
  Pa as extraRuleBlocks,
  _a as extraRuleKey,
  Ma as faceArtBounds,
  va as faceCanvas,
  wa as faceCornerRadius,
  La as faceEtchingSymbol,
  Oa as faceFrame,
  xa as faceLayoutStyle,
  Fa as faceManaAssets,
  Ia as faceRects,
  Ga as faceSetSymbol,
  ja as faceStats,
  Ba as fetchCanvasAsset,
  ka as framePlate,
  Na as framePlateUrls,
  Da as fromMtgjsonCard,
  Ua as fromScryfallCard,
  za as hasExtraRules,
  Ha as hasOvalSecurityStamp,
  Ya as illustrationCover,
  Va as illustrationTarget,
  Ka as indicatorColors,
  Wa as inspectionCardFace,
  qa as isRetro,
  $a as layoutRules,
  Ja as loadCanvasFonts,
  Xa as loadCanvasImages,
  Qa as loadRetroFont,
  Za as manaSymbolAsset,
  ae as mountedSecurityStamp,
  ee as normalizeColors,
  te as ordinaryTextLayout,
  se as paintAbilityEmblem,
  ne as paintAdjustedSymbols,
  re as paintAssembledFace,
  oe as paintCardStatus,
  ie as paintEtchingMask,
  le as paintExtraRules,
  ce as paintFittedText,
  de as paintIllustration,
  fe as paintIndicatorSectors,
  be as paintMana,
  pe as paintPlaneswalkerPaper,
  me as paintRetroFace,
  ue as paintRules,
  ye as paintRulesLayout,
  he as paintSetSymbol,
  ge as paintSpecialRules,
  Se as paintTypeColorIndicator,
  Te as panelRect,
  Re as panelStyle,
  Ce as panelTransform,
  Ee as pixels,
  Ae as planeswalkerInkLimits,
  Pe as planeswalkerRuleRows,
  _e as prepareColorIndicators,
  Me as printingBorder,
  ve as printingCalibrationApiVersion,
  we as printingCalibrationOptions,
  Le as printingCalibrationProfiles,
  Oe as printingElementSupport,
  xe as printingPresetApiVersion,
  Fe as printingPresetCompatibility,
  Ie as printingPresets,
  Ge as printingStyleApiVersion,
  je as printingStyleOptions,
  Be as printingStyles,
  ke as profileAssets,
  Ne as resolveArtPlacement,
  De as resolveCardProfile,
  Ue as resolveColorIndicator,
  ze as resolveFrameColors,
  He as resolvePrintingCalibration,
  Ye as resolvePrintingPreset,
  Ve as resolvePrintingStyle,
  Ke as resolveScryfallPrinting,
  We as resolveSetCalibrationCandidate,
  qe as resolveSetTitleCalibration,
  $e as retroAssets,
  Je as retroBasicSymbol,
  Xe as retroBorder,
  Qe as retroBorderMask,
  Ze as retroEarly,
  at as retroFamily,
  n as retroFontAssets,
  et as retroFrameAsset,
  tt as retroFrameFilter,
  st as retroFrameRect,
  nt as retroInk,
  rt as retroPx,
  ot as retroRects,
  it as retroRulesSize,
  lt as retroSetSymbol,
  ct as retroStock,
  dt as retroTextLayout,
  ft as ruleBadgeAsset,
  bt as rulesDensity,
  pt as rulesFont,
  mt as rulesFontSize,
  ut as rulesLayoutRequest,
  yt as rulesLines,
  ht as sagaRuleLayout,
  gt as sagaTextbox,
  Wt as setAssetFetcher,
  St as setCalibrationApiVersion,
  Tt as setSymbolAsset,
  Rt as setSymbolCrop,
  f as setSymbolFilter,
  Ct as setSymbolVector,
  Et as sizedCanvasSvg,
  At as spacedManaBounds,
  Pt as specialPaperColor,
  _t as specialRuleRows,
  Mt as specialRules,
  vt as splitHasFuse,
  wt as splitPanels,
  Lt as splitTextScale,
  Ot as standardTemplateAssets,
  xt as standardTemplateParts,
  Ft as standardTemplateRects,
  It as symbolTextParts,
  Gt as templateMaterial,
  jt as validateArtPlacement,
  Bt as validateColorIndicator,
  kt as validatePrintingCalibration,
  Nt as validatePrintingStyle,
  Dt as validateSymbolAdjustment,
  Ut as visibleArt,
  zt as withCardWording,
  Ht as withRulesLayoutRequests,
  Yt as withSetCalibration,
  Vt as wordingParagraphs
};
