#!/usr/bin/env python3
"""
Offline 1200x896 (4:3) Landing Illustration Renderer for Little Steps Maze.

Renders a cozy storybook toy-box cover illustration using the repository's real
ES-module SVG artwork (`src/sprites.js`, `src/themes.js`) and stylesheets
(`styles/sprites.css`, `styles/themes.css`) via headless Playwright Chromium
at 2x supersampling (2400x1792), downsampled with Pillow LANCZOS to an exact
1200x896 baseline RGB JPEG for Playroom Hub & OpenGraph parity.

Usage:
    python3 scripts/render-landing.py
    python3 scripts/render-landing.py --output /tmp/preview.jpg
"""

from __future__ import annotations

import argparse
import io
import os
import sys
import tempfile
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT = REPO_ROOT / "assets" / "maze-game.jpg"

MIME_TYPES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


def build_render_html(width: int, height: int) -> str:
    """Return the self-contained local render document importing real repo modules."""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width={width}, height={height}, initial-scale=1.0" />
  <title>Little Steps Maze — Landing Cover Render</title>
  <link rel="stylesheet" href="./styles/themes.css" />
  <link rel="stylesheet" href="./styles/sprites.css" />
  <style>
    /* Deterministic offline render: freeze all animations/transitions */
    *, *::before, *::after {{
      box-sizing: border-box;
      animation: none !important;
      transition: none !important;
    }}

    html, body {{
      margin: 0;
      padding: 0;
      width: {width}px;
      height: {height}px;
      overflow: hidden;
      background: #f8f2e2;
      font-family: 'Loma', 'DejaVu Sans', 'Liberation Sans', sans-serif;
      -webkit-font-smoothing: antialiased;
    }}

    .cover-canvas {{
      position: relative;
      width: {width}px;
      height: {height}px;
      overflow: hidden;
      background: linear-gradient(
        180deg,
        #8fd5fa 0%,
        #cfeeff 25%,
        #fff2d6 41%,
        #c7e9b5 49%,
        #e5f2d4 72%,
        #f8f1dc 100%
      );
    }}

    /* Layer 1: Unified 5-World Storybook Horizon Panorama */
    .horizon-layer {{
      position: absolute;
      top: 0;
      left: 0;
      width: 1200px;
      height: 410px;
      pointer-events: none;
      z-index: 1;
    }}

    .horizon-layer svg {{
      width: 100%;
      height: 100%;
      display: block;
    }}

    /* Soft Storybook Meadow & Play-Mat Foreground Base */
    .meadow-layer {{
      position: absolute;
      left: 0;
      top: 266px;
      width: 1200px;
      height: 630px;
      pointer-events: none;
      z-index: 2;
    }}

    /* Layer 2: Hero Foreground Stage (strictly inside safe margins) */
    .stage-row {{
      position: absolute;
      left: 56px;
      top: 294px;
      width: 1088px;
      height: 544px;
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      gap: 26px;
      z-index: 5;
    }}

    /* Layer 2A: Tactile 3D Maze Board (712 x 544) */
    .maze-board-shell {{
      position: relative;
      width: 712px;
      height: 544px;
      background: linear-gradient(180deg, #567399 0%, #466183 100%);
      border-radius: 34px;
      padding: 18px;
      box-shadow:
        0 14px 0 #2e4461,
        0 26px 46px rgba(24, 38, 62, 0.28),
        inset 0 3px 0 rgba(255, 255, 255, 0.24);
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      grid-template-rows: repeat(3, 1fr);
      gap: 10px;
    }}

    .tile {{
      position: relative;
      border-radius: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: visible;
    }}

    .tile-path {{
      background: #d8c8ad;
      box-shadow:
        inset 0 4px 0 rgba(255, 255, 255, 0.42),
        inset 0 -4px 0 rgba(133, 108, 72, 0.22);
    }}

    .tile-path-alt {{
      background: #cab898;
      box-shadow:
        inset 0 4px 0 rgba(255, 255, 255, 0.34),
        inset 0 -4px 0 rgba(120, 96, 62, 0.24);
    }}

    .tile-start {{
      background: linear-gradient(180deg, #c2e5cf 0%, #a9d5ba 100%);
      box-shadow:
        inset 0 0 0 5px rgba(34, 128, 86, 0.32),
        inset 0 4px 0 rgba(255, 255, 255, 0.48);
    }}

    .tile-goal {{
      background: linear-gradient(180deg, #f6de94 0%, #e8c76d 100%);
      box-shadow:
        inset 0 0 0 5px rgba(214, 146, 18, 0.44),
        0 0 18px rgba(255, 214, 92, 0.42);
    }}

    .tile-wall {{
      background: linear-gradient(180deg, #43648c 0%, #314e70 100%);
      border: 3px solid #1d314b;
      box-shadow:
        inset 0 6px 0 #5b7fa8,
        inset 0 -8px 0 #213752,
        0 4px 8px rgba(18, 30, 48, 0.25);
      overflow: hidden;
    }}

    .tile-wall .wall-decor-wrap {{
      width: 78%;
      height: 78%;
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 4px 4px rgba(13, 24, 40, 0.32));
    }}

    .tile-wall .wall-decor-svg {{
      width: 100%;
      height: 100%;
      display: block;
    }}

    /* Hero Character Wrappers — Explicit Critical CSS Overrides */
    .hero-char {{
      position: relative;
      width: 156px;
      height: 156px;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 4;
      filter:
        drop-shadow(0 8px 6px rgba(22, 34, 52, 0.28))
        drop-shadow(0 0 2px rgba(255, 255, 255, 0.55));
    }}

    .hero-char .sprite-inner {{
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
    }}

    /* CRITICAL FIX: Hide .bonk-stars completely on cover characters */
    .hero-char .bonk-stars {{
      display: none !important;
      opacity: 0 !important;
      visibility: hidden !important;
    }}

    /* CRITICAL FIX: Force ONLY ONE facial expression per character */
    .hero-char .sprite-svg .face-idle,
    .hero-char .sprite-svg .face-walking,
    .hero-char .sprite-svg .face-bonk,
    .hero-char .sprite-svg .face-celebrate {{
      display: none !important;
      opacity: 0 !important;
    }}

    .hero-char[data-state="idle"] .sprite-svg .face-idle,
    .hero-char[data-state="walking"] .sprite-svg .face-walking,
    .hero-char[data-state="celebrate"] .sprite-svg .face-celebrate {{
      display: inline !important;
      opacity: 1 !important;
    }}

    /* Facing flip + Numberblock numeral upright counter-flip */
    .hero-char[data-facing="left"] .sprite-svg {{
      transform: scaleX(-1);
    }}

    .hero-char[data-char="numberblock"][data-facing="left"] .numberling-flip {{
      transform-box: view-box;
      transform-origin: 50px 14px;
      transform: scaleX(-1);
    }}

    /* Expressive Static Storybook Poses (deterministic, zero animations) */
    .hero-char[data-char="bunny"] .body-group {{
      transform: translateY(-4px) rotate(2.5deg);
    }}
    .hero-char[data-char="bunny"] .arm-left {{
      transform: rotate(52deg);
    }}
    .hero-char[data-char="bunny"] .arm-right {{
      transform: rotate(-52deg);
    }}
    .hero-char[data-char="bunny"] .ear-left {{
      transform: rotate(-8deg);
    }}
    .hero-char[data-char="bunny"] .ear-right {{
      transform: rotate(10deg);
    }}

    .hero-char[data-char="dino"] .body-group {{
      transform: translateY(-2px) rotate(-3.5deg);
    }}
    .hero-char[data-char="dino"] .tail-group {{
      transform: rotate(13deg);
    }}
    .hero-char[data-char="dino"] .arm-right {{
      transform: rotate(-20deg);
    }}

    .hero-char[data-char="astronaut"] .body-group {{
      transform: translateY(-6px) rotate(5deg);
    }}
    .hero-char[data-char="astronaut"] .arm-left {{
      transform: rotate(32deg);
    }}
    .hero-char[data-char="astronaut"] .arm-right {{
      transform: rotate(-44deg);
    }}
    .hero-char[data-char="astronaut"] .jetpack-flame {{
      opacity: 1 !important;
      transform: scaleY(1.22) !important;
      filter: drop-shadow(0 0 6px rgba(255, 196, 68, 0.95));
    }}

    .hero-char[data-char="numberblock"] .body-group {{
      transform: translateY(-3px) rotate(-2deg);
    }}
    .hero-char[data-char="numberblock"] .arm-left {{
      transform: rotate(46deg);
    }}
    .hero-char[data-char="numberblock"] .arm-right {{
      transform: rotate(-46deg);
    }}
    .hero-char[data-char="numberblock"] .numberling {{
      transform: translateY(-2px) scale(1.08);
    }}

    /* Trail Footprints Tile */
    .trail-pair {{
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
    }}

    .trail-step {{
      position: absolute;
      width: 62px;
      height: 62px;
      color: #5b789b;
      opacity: 0.92;
      filter: drop-shadow(0 2px 2px rgba(255, 255, 255, 0.45));
    }}

    .trail-step.step-1 {{
      left: 16px;
      top: 56px;
      transform: rotate(-6deg);
    }}

    .trail-step.step-2 {{
      right: 16px;
      top: 34px;
      transform: rotate(5deg);
    }}

    .trail-step svg {{
      width: 100%;
      height: 100%;
      display: block;
    }}

    /* Goal Treat Wrappers */
    .goal-wrap {{
      width: 128px;
      height: 128px;
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 6px 8px rgba(145, 92, 10, 0.28));
    }}

    .goal-wrap svg {{
      width: 100%;
      height: 100%;
      display: block;
    }}

    /* Layer 2B: Tactile Toy-Box Control Dock (350 x 544) */
    .control-dock {{
      width: 350px;
      height: 544px;
      background: linear-gradient(180deg, #fffefb 0%, #fffaf0 100%);
      border: 4px solid #c9d8e6;
      border-radius: 34px;
      padding: 20px 18px 22px;
      box-shadow:
        0 14px 0 #b8cadb,
        0 26px 44px rgba(35, 55, 82, 0.2),
        inset 0 4px 0 rgba(255, 255, 255, 0.9);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
    }}

    /* Planned Arrow Slot Tray */
    .slot-tray {{
      width: 308px;
      background: #eef4fa;
      border: 3px solid #d5e2ee;
      border-radius: 24px;
      padding: 11px 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      box-shadow: inset 0 4px 8px rgba(45, 72, 104, 0.08);
    }}

    .slot-pill {{
      width: 65px;
      height: 66px;
      border-radius: 17px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
    }}

    .slot-pill.dir-up {{
      background: linear-gradient(180deg, #4eaaff 0%, #3b9eff 100%);
      box-shadow: 0 6px 0 #1e6fc7, inset 0 3px 0 rgba(255, 255, 255, 0.34);
    }}

    .slot-pill.dir-down {{
      background: linear-gradient(180deg, #ffbd47 0%, #ffad29 100%);
      box-shadow:
        0 6px 0 #cc7d08,
        0 0 0 4px rgba(255, 210, 63, 0.72),
        inset 0 3px 0 rgba(255, 255, 255, 0.34);
    }}

    .slot-pill.dir-left {{
      background: linear-gradient(180deg, #ff7e92 0%, #ff6b81 100%);
      box-shadow: 0 6px 0 #d13d54, inset 0 3px 0 rgba(255, 255, 255, 0.34);
    }}

    .slot-pill.dir-right {{
      background: linear-gradient(180deg, #3bd3c5 0%, #2ec4b6 100%);
      box-shadow: 0 6px 0 #198c82, inset 0 3px 0 rgba(255, 255, 255, 0.34);
    }}

    /* Chunky 4-Direction D-Pad */
    .dpad-grid {{
      width: 308px;
      display: grid;
      grid-template-columns: repeat(3, 94px);
      grid-template-rows: repeat(2, 94px);
      gap: 13px;
      justify-content: center;
      align-content: center;
      padding-bottom: 6px;
    }}

    .dpad-btn {{
      width: 94px;
      height: 94px;
      border-radius: 25px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
    }}

    .dpad-btn.btn-up {{
      grid-column: 2;
      grid-row: 1;
      background: linear-gradient(180deg, #4faaff 0%, #3b9eff 100%);
      box-shadow: 0 9px 0 #1e6fc7, 0 14px 20px rgba(30, 111, 199, 0.24), inset 0 4px 0 rgba(255, 255, 255, 0.34);
    }}

    .dpad-btn.btn-left {{
      grid-column: 1;
      grid-row: 2;
      background: linear-gradient(180deg, #ff8093 0%, #ff6b81 100%);
      box-shadow: 0 9px 0 #d13d54, 0 14px 20px rgba(209, 61, 84, 0.24), inset 0 4px 0 rgba(255, 255, 255, 0.34);
    }}

    .dpad-btn.btn-down {{
      grid-column: 2;
      grid-row: 2;
      background: linear-gradient(180deg, #ffbc45 0%, #ffad29 100%);
      box-shadow: 0 9px 0 #cc7d08, 0 14px 20px rgba(204, 125, 8, 0.24), inset 0 4px 0 rgba(255, 255, 255, 0.34);
    }}

    .dpad-btn.btn-right {{
      grid-column: 3;
      grid-row: 2;
      background: linear-gradient(180deg, #3cd4c6 0%, #2ec4b6 100%);
      box-shadow: 0 9px 0 #198c82, 0 14px 20px rgba(25, 140, 130, 0.24), inset 0 4px 0 rgba(255, 255, 255, 0.34);
    }}

    /* Big Cheerful Green GO! Button */
    .go-btn {{
      width: 308px;
      height: 102px;
      border-radius: 28px;
      background: linear-gradient(180deg, #3ee371 0%, #2ec95c 100%);
      box-shadow:
        0 11px 0 #1a913e,
        0 0 0 7px rgba(46, 201, 92, 0.22),
        0 18px 26px rgba(26, 145, 62, 0.28),
        inset 0 5px 0 rgba(255, 255, 255, 0.36);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin-bottom: 6px;
    }}

    /* Layer 3: Sparkles & Confetti Accents */
    .confetti-layer {{
      position: absolute;
      inset: 0;
      width: 1200px;
      height: 896px;
      pointer-events: none;
      z-index: 8;
    }}
  </style>
</head>
<body data-world="london">
  <div class="cover-canvas" id="cover-canvas">
    <!-- Layer 1: Unified 5-World Storybook Horizon -->
    <div class="horizon-layer">
      <svg id="horizon-svg" viewBox="0 0 1200 410" xmlns="http://www.w3.org/2000/svg">
        <defs id="horizon-defs">
          <linearGradient id="landing-sky-main" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#8cd5fb" />
            <stop offset="56%" stop-color="#d8f2ff" />
            <stop offset="100%" stop-color="#fff4d6" />
          </linearGradient>
          <linearGradient id="landing-twilight-glaze" x1="0" y1="0" x2="1" y2="0.15">
            <stop offset="0%" stop-color="#a2b4f7" stop-opacity="0" />
            <stop offset="58%" stop-color="#a2b4f7" stop-opacity="0" />
            <stop offset="78%" stop-color="#b49df2" stop-opacity="0.44" />
            <stop offset="100%" stop-color="#7c96e6" stop-opacity="0.58" />
          </linearGradient>
          <radialGradient id="landing-sun-aura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fff8bd" stop-opacity="0.96" />
            <stop offset="45%" stop-color="#ffe785" stop-opacity="0.55" />
            <stop offset="100%" stop-color="#ffe785" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="landing-water-band" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#5ec2ea" />
            <stop offset="100%" stop-color="#358ec4" />
          </linearGradient>
          <linearGradient id="landing-hill-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#a7e291" />
            <stop offset="100%" stop-color="#78c474" />
          </linearGradient>
          <linearGradient id="landing-snow-bank" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="100%" stop-color="#dfeeff" />
          </linearGradient>
        </defs>

        <!-- Seamless Warm Golden-Hour Sky + Right-Side Twilight Glaze -->
        <rect x="0" y="0" width="1200" height="360" fill="url(#landing-sky-main)" />
        <rect x="0" y="0" width="1200" height="330" fill="url(#landing-twilight-glaze)" />

        <!-- Golden Storybook Sun -->
        <circle cx="404" cy="84" r="92" fill="url(#landing-sun-aura)" />
        <circle cx="404" cy="84" r="32" fill="#ffe169" />
        <circle cx="398" cy="78" r="13" fill="#fff7b8" opacity="0.72" />

        <!-- Whisper of Pastel Aurora Over North Pole (Right Sky) -->
        <path d="M845 56 C925 20 1005 68 1095 34 C1138 18 1172 32 1200 22 L1200 42 C1168 52 1136 40 1095 54 C1005 86 925 42 845 70 Z" fill="url(#world-north-pole-aurora-a)" opacity="0.56" />

        <!-- Fluffy Storybook Clouds (kept away from extreme corners) -->
        <g fill="#ffffff" opacity="0.94">
          <path d="M236 74 C236 62 248 54 261 57 C269 46 289 47 297 59 C310 58 320 67 318 78 C317 83 312 86 306 86 L246 86 C239 86 236 80 236 74 Z" />
          <path d="M246 82 L306 82 C311 82 314 85 307 87 L244 87 C239 87 239 82 246 82 Z" fill="#dceeff" />

          <path d="M494 64 C494 54 504 47 515 50 C522 40 540 41 547 52 C558 51 567 59 565 68 C564 73 560 75 554 75 L503 75 C497 75 494 70 494 64 Z" />
          <path d="M503 71 L554 71 C558 71 561 74 555 76 L501 76 C497 76 497 71 503 71 Z" fill="#dceeff" />

          <path d="M726 76 C726 67 735 61 745 64 C752 55 768 56 774 66 C784 65 792 71 790 79 C789 83 785 85 780 85 L734 85 C729 85 726 81 726 76 Z" opacity="0.88" />
        </g>

        <!-- Twinkling Stars Over Singapore & North Pole -->
        <g fill="#fff8c9">
          <path d="M842 46 L845 54 L853 57 L845 60 L842 68 L839 60 L831 57 L839 54 Z" opacity="0.92" />
          <path d="M976 42 L978.5 48.5 L985 51 L978.5 53.5 L976 60 L973.5 53.5 L967 51 L973.5 48.5 Z" opacity="0.9" />
          <path d="M1086 58 L1089 65 L1096 68 L1089 71 L1086 78 L1083 71 L1076 68 L1083 65 Z" opacity="0.95" />
          <circle cx="892" cy="44" r="3" />
          <circle cx="934" cy="70" r="2.4" />
          <circle cx="1028" cy="48" r="3.2" />
          <circle cx="1136" cy="48" r="2.6" />
        </g>

        <!-- Distant Soft Rolling Horizon Hills Behind Landmarks -->
        <path d="M0 282 Q150 242 320 268 Q490 240 660 272 Q830 244 985 268 Q1095 248 1200 264 L1200 340 L0 340 Z" fill="url(#landing-hill-back)" opacity="0.8" />

        <!-- Sparkling Bay Water Under London, San Francisco, New York & Singapore -->
        <path d="M0 266 Q220 256 460 266 Q680 274 940 266 L940 314 L0 314 Z" fill="url(#landing-water-band)" />
        <g stroke="#c7eeff" stroke-width="3" stroke-linecap="round" opacity="0.72">
          <line x1="274" y1="278" x2="332" y2="278" />
          <line x1="398" y1="284" x2="462" y2="284" />
          <line x1="518" y1="278" x2="564" y2="278" />
          <line x1="762" y1="280" x2="818" y2="280" />
        </g>

        <!-- Container for Real Repo World Landmarks (injected via src/themes.js) -->
        <g id="horizon-landmarks"></g>

        <!-- Snowy Bank Under North Pole Workshop & Pines -->
        <path d="M916 280 Q996 256 1084 268 Q1148 258 1200 268 L1200 326 L916 326 Z" fill="url(#landing-snow-bank)" stroke="#a8c9ea" stroke-width="2.5" />
      </svg>
    </div>

    <!-- Foreground Meadow Sweep Transitioning Behind Board & Dock -->
    <svg class="meadow-layer" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="landing-meadow-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#8cd879" />
          <stop offset="16%" stop-color="#a5df8f" />
          <stop offset="48%" stop-color="#dff0cf" />
          <stop offset="100%" stop-color="#faf2de" />
        </linearGradient>
      </defs>
      <path d="M0 24 Q240 -2 500 20 Q780 42 1020 14 Q1125 4 1200 18 L1200 630 L0 630 Z" fill="url(#landing-meadow-front)" />
      <path d="M0 24 Q240 -2 500 20 Q780 42 1020 14 Q1125 4 1200 18" fill="none" stroke="#6ebb63" stroke-width="4" opacity="0.65" />
    </svg>

    <!-- Layer 2: Hero Foreground Stage (Maze Board + Control Dock) -->
    <div class="stage-row">
      <!-- 4x3 Tactile 3D Maze Board -->
      <div class="maze-board-shell" id="maze-board-shell"></div>

      <!-- Tactile Toy-Box Control Dock -->
      <div class="control-dock">
        <div class="slot-tray" id="slot-tray"></div>
        <div class="dpad-grid" id="dpad-grid"></div>
        <div class="go-btn" id="go-btn">
          <svg width="248" height="72" viewBox="0 0 248 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
              <filter id="landing-go-shadow" x="-10%" y="-15%" width="120%" height="140%">
                <feDropShadow dx="0" dy="3.5" stdDeviation="1.2" flood-color="#147330" flood-opacity="0.55" />
              </filter>
            </defs>
            <g filter="url(#landing-go-shadow)">
              <!-- Rounded Play Triangle -->
              <path d="M36 16 C36 11.8 40.6 9.2 44.2 11.4 L78.8 31.8 C82.2 33.8 82.2 38.8 78.8 40.8 L44.2 61.2 C40.6 63.4 36 60.8 36 56.6 Z" fill="#ffffff" />
              <!-- Bubbly Toy-Box Stroked GO! Lettering (100% offline local fonts) -->
              <text
                x="156"
                y="54"
                text-anchor="middle"
                font-family="'DejaVu Sans', 'Loma', 'Liberation Sans', sans-serif"
                font-size="52"
                font-weight="900"
                letter-spacing="1.5"
                fill="#ffffff"
                stroke="#ffffff"
                stroke-width="3.2"
                stroke-linejoin="round"
                stroke-linecap="round"
                paint-order="stroke"
              >GO!</text>
            </g>
          </svg>
        </div>
      </div>
    </div>

    <!-- Layer 3: Playful Storybook Sparkles & Confetti Accents -->
    <svg class="confetti-layer" viewBox="0 0 1200 896" xmlns="http://www.w3.org/2000/svg">
      <!-- Golden 4-point sparkles placed cleanly in open sky & stage-gap air -->
      <g fill="#ffe169" stroke="#d99a1e" stroke-width="1.3" stroke-linejoin="round">
        <path d="M781 368 L784 376 L792 379 L784 382 L781 390 L778 382 L770 379 L778 376 Z" />
        <path d="M781 620 L783.6 627.4 L791 630 L783.6 632.6 L781 640 L778.4 632.6 L771 630 L778.4 627.4 Z" />
        <path d="M352 146 L354.5 152.5 L361 155 L354.5 157.5 L352 164 L349.5 157.5 L343 155 L349.5 152.5 Z" />
        <path d="M736 132 L738.5 138.5 L745 141 L738.5 143.5 L736 150 L733.5 143.5 L727 141 L733.5 138.5 Z" />
        <path d="M926 112 L928.5 118.5 L935 121 L928.5 123.5 L926 130 L923.5 123.5 L917 121 L923.5 118.5 Z" />
      </g>
      <!-- Tiny festive confetti pills cleanly in the stage gap & margins -->
      <rect x="774" y="476" width="14" height="6.5" rx="3.2" fill="#ff6b81" transform="rotate(-26 781 479)" />
      <rect x="774" y="548" width="13" height="6.5" rx="3.2" fill="#ffad29" transform="rotate(32 780 551)" />
      <circle cx="781" cy="706" r="4.5" fill="#3b9eff" />
      <circle cx="781" cy="316" r="4.5" fill="#2ec4b6" />
      <circle cx="781" cy="774" r="4.5" fill="#ff79c6" />
    </svg>
  </div>

  <script type="module">
    import {{
      getSpriteMarkup,
      getGoalMarkup,
      getTrailMarkup,
      getArrowIconSvg,
    }} from './src/sprites.js';
    import {{
      WORLD_ORDER,
      getWorldBackdropSvg,
      getWallDecorSvg,
    }} from './src/themes.js';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const parser = new DOMParser();

    function parseSvgRoot(svgString) {{
      // Ensure explicit SVG XML namespace so DOMParser creates true SVGElement nodes
      const namespaced = svgString.includes('xmlns=')
        ? svgString
        : svgString.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
      const doc = parser.parseFromString(namespaced, 'image/svg+xml');
      const err = doc.querySelector('parsererror');
      if (err) {{
        throw new Error('SVG parse error: ' + err.textContent);
      }}
      if (doc.documentElement.namespaceURI !== SVG_NS) {{
        throw new Error('Parsed SVG root is not in SVG namespace');
      }}
      return doc.documentElement;
    }}

    function importNodeToSvg(node) {{
      return document.importNode(node, true);
    }}

    function appendWorldDefs(worldSvg, defsTarget) {{
      const defs = worldSvg.querySelector('defs');
      if (!defs) return;
      for (const child of Array.from(defs.children)) {{
        defsTarget.appendChild(importNodeToSvg(child));
      }}
    }}

    function directGroups(svgEl) {{
      return Array.from(svgEl.children).filter(
        (el) => el.tagName.toLowerCase() === 'g'
      );
    }}

    function wrapGroup(nodes, transform) {{
      const g = document.createElementNS(SVG_NS, 'g');
      g.setAttribute('transform', transform);
      for (const node of nodes) {{
        g.appendChild(importNodeToSvg(node));
      }}
      return g;
    }}

    /* --------------------------------------------------------------------
       1. Build Unified 5-World Storybook Panorama from Real src/themes.js
       -------------------------------------------------------------------- */
    const horizonDefs = document.getElementById('horizon-defs');
    const landmarksLayer = document.getElementById('horizon-landmarks');

    const worldSvgs = {{}};
    for (const worldId of WORLD_ORDER) {{
      const svg = parseSvgRoot(getWorldBackdropSvg(worldId));
      appendWorldDefs(svg, horizonDefs);
      worldSvgs[worldId] = svg;
    }}

    // World 1: London (London Eye behind + Big Ben & Parliament on left)
    const londonGroups = directGroups(worldSvgs['london']);
    const londonEye = londonGroups[1].cloneNode(true);
    londonEye.setAttribute('opacity', '0.88');
    landmarksLayer.appendChild(
      wrapGroup([londonEye], 'translate(-194, 96) scale(1.38)')
    );
    const londonBigBen = londonGroups[2];
    landmarksLayer.appendChild(
      wrapGroup([londonBigBen], 'translate(-82, 58) scale(1.75)')
    );

    // World 2: San Francisco (Golden Gate Bridge + Cheerful Sailboat)
    const sfGroups = directGroups(worldSvgs['san-francisco']);
    const sfBridge = sfGroups[1];
    const sfSailboat = sfGroups[3];
    landmarksLayer.appendChild(
      wrapGroup([sfBridge], 'translate(226, 122) scale(0.71, 1.32)')
    );
    landmarksLayer.appendChild(
      wrapGroup([sfSailboat], 'translate(99, 134) scale(1.22)')
    );

    // World 3: New York (Empire State Skyline softly behind + Hero Statue of Liberty)
    const nyGroups = directGroups(worldSvgs['new-york']);
    const nySkyline = nyGroups[1];
    const nyLiberty = nyGroups[2];
    landmarksLayer.appendChild(
      wrapGroup([nySkyline], 'translate(432, 92) scale(0.58, 1.38)')
    );
    landmarksLayer.appendChild(
      wrapGroup([nyLiberty], 'translate(402, 62) scale(1.68)')
    );

    // World 4: Singapore (Gardens by the Bay Supertrees & OCBC Skyway)
    const sgGroups = directGroups(worldSvgs['singapore']);
    const sgSupertrees = sgGroups[2];
    landmarksLayer.appendChild(
      wrapGroup([sgSupertrees], 'translate(284, 94) scale(0.91, 1.50)')
    );

    // World 5: Santa's North Pole (Snowy Pines + Cozy Workshop + Candy Cane)
    const npGroups = directGroups(worldSvgs['north-pole']);
    const npPines = npGroups[1].cloneNode(true);
    const npPineTrees = Array.from(npPines.children);

    const leftPineHolder = document.createElementNS(SVG_NS, 'g');
    leftPineHolder.setAttribute('stroke', '#124a38');
    leftPineHolder.setAttribute('stroke-width', '2.1');
    leftPineHolder.setAttribute('stroke-linecap', 'round');
    leftPineHolder.setAttribute('stroke-linejoin', 'round');
    leftPineHolder.appendChild(importNodeToSvg(npPineTrees[1]));
    landmarksLayer.appendChild(
      wrapGroup([leftPineHolder], 'translate(772, 122) scale(1.10, 1.28)')
    );

    const rightPineHolder = document.createElementNS(SVG_NS, 'g');
    rightPineHolder.setAttribute('stroke', '#124a38');
    rightPineHolder.setAttribute('stroke-width', '2.1');
    rightPineHolder.setAttribute('stroke-linecap', 'round');
    rightPineHolder.setAttribute('stroke-linejoin', 'round');
    rightPineHolder.appendChild(importNodeToSvg(npPineTrees[4]));
    landmarksLayer.appendChild(
      wrapGroup([rightPineHolder], 'translate(402, 122) scale(1.08, 1.28)')
    );

    const npWorkshop = npGroups[2];
    landmarksLayer.appendChild(
      wrapGroup([npWorkshop], 'translate(674, 110) scale(0.90, 1.32)')
    );

    const npCanes = npGroups[3];
    const leftCanePaths = Array.from(npCanes.children).slice(0, 3);
    const caneGroup = document.createElementNS(SVG_NS, 'g');
    caneGroup.setAttribute('stroke-linecap', 'round');
    caneGroup.setAttribute('stroke-linejoin', 'round');
    for (const p of leftCanePaths) {{
      caneGroup.appendChild(importNodeToSvg(p));
    }}
    landmarksLayer.appendChild(
      wrapGroup([caneGroup], 'translate(642, 120) scale(1.12, 1.24)')
    );

    /* --------------------------------------------------------------------
       2. Build 4x3 Tactile Maze Board with ALL 4 Characters + 5 World Props
       -------------------------------------------------------------------- */
    const boardEl = document.getElementById('maze-board-shell');

    const tileSpecs = [
      // Row 0
      {{
        kind: 'wall',
        world: 'london',
        r: 0,
        c: 0, // Red Phone Box
      }},
      {{
        kind: 'path-alt',
        hero: {{ charId: 'dino', state: 'walking', facing: 'right' }},
      }},
      {{
        kind: 'wall',
        world: 'north-pole',
        r: 0,
        c: 3, // Snowy Pine Tree
      }},
      {{
        kind: 'path-alt',
        hero: {{ charId: 'astronaut', state: 'walking', facing: 'left' }},
      }},
      // Row 1
      {{
        kind: 'start',
        hero: {{ charId: 'bunny', state: 'celebrate', facing: 'right' }},
      }},
      {{
        kind: 'path',
        trails: {{ charId: 'bunny', dir: 'right' }},
      }},
      {{
        kind: 'path',
        hero: {{ charId: 'numberblock', state: 'celebrate', facing: 'right', numberValue: 3 }},
      }},
      {{
        kind: 'goal',
        goalChar: 'bunny', // Carrot
      }},
      // Row 2
      {{
        kind: 'wall',
        world: 'san-francisco',
        r: 0,
        c: 0, // Mini Cable Car
      }},
      {{
        kind: 'wall',
        world: 'singapore',
        r: 0,
        c: 0, // Mini Glowing Supertree
      }},
      {{
        kind: 'goal',
        goalChar: 'astronaut', // Glowing Star
      }},
      {{
        kind: 'wall',
        world: 'new-york',
        r: 0,
        c: 0, // Mini Yellow Taxi
      }},
    ];

    for (const spec of tileSpecs) {{
      const tile = document.createElement('div');
      tile.className = 'tile tile-' + spec.kind;

      if (spec.kind === 'wall') {{
        const decorSvg = getWallDecorSvg(spec.world, spec.r, spec.c);
        if (!decorSvg) {{
          throw new Error(`Expected wall decor SVG for ${{spec.world}} (${{spec.r}},${{spec.c}})`);
        }}
        const wrap = document.createElement('div');
        wrap.className = 'wall-decor-wrap';
        wrap.innerHTML = decorSvg;
        tile.appendChild(wrap);
      }} else if (spec.hero) {{
        const hero = document.createElement('div');
        hero.className = 'hero-char';
        hero.dataset.char = spec.hero.charId;
        hero.dataset.state = spec.hero.state;
        hero.dataset.facing = spec.hero.facing;
        const opts = {{ idPrefix: 'cover-' + spec.hero.charId }};
        if (spec.hero.numberValue !== undefined) {{
          opts.numberValue = spec.hero.numberValue;
        }}
        hero.innerHTML = getSpriteMarkup(spec.hero.charId, opts);
        tile.appendChild(hero);
      }} else if (spec.trails) {{
        const pair = document.createElement('div');
        pair.className = 'trail-pair';
        const step1 = document.createElement('div');
        step1.className = 'trail-step step-1';
        step1.innerHTML = getTrailMarkup(spec.trails.charId, spec.trails.dir);
        const step2 = document.createElement('div');
        step2.className = 'trail-step step-2';
        step2.innerHTML = getTrailMarkup(spec.trails.charId, spec.trails.dir);
        pair.appendChild(step1);
        pair.appendChild(step2);
        tile.appendChild(pair);
      }} else if (spec.goalChar) {{
        const goalWrap = document.createElement('div');
        goalWrap.className = 'goal-wrap';
        goalWrap.innerHTML = getGoalMarkup(spec.goalChar);
        tile.appendChild(goalWrap);
      }}

      boardEl.appendChild(tile);
    }}

    /* --------------------------------------------------------------------
       3. Build Arrow Slot Tray & 4-Direction Tactile D-Pad
       -------------------------------------------------------------------- */
    const slotTray = document.getElementById('slot-tray');
    for (const dir of ['right', 'up', 'right', 'down']) {{
      const pill = document.createElement('div');
      pill.className = 'slot-pill dir-' + dir;
      pill.innerHTML = getArrowIconSvg(dir, 36);
      slotTray.appendChild(pill);
    }}

    const dpadGrid = document.getElementById('dpad-grid');
    for (const dir of ['up', 'left', 'down', 'right']) {{
      const btn = document.createElement('div');
      btn.className = 'dpad-btn btn-' + dir;
      btn.innerHTML = getArrowIconSvg(dir, 50);
      dpadGrid.appendChild(btn);
    }}

    /* --------------------------------------------------------------------
       4. Self-Check DOM & SVG Geometry Integrity Before Marking Ready
       -------------------------------------------------------------------- */
    const landmarkBox = landmarksLayer.getBBox();
    if (landmarkBox.width < 950 || landmarkBox.height < 120) {{
      throw new Error(
        `Horizon landmarks bounding box unexpectedly small: ${{landmarkBox.width}}x${{landmarkBox.height}}`
      );
    }}

    const heroes = Array.from(document.querySelectorAll('.hero-char'));
    if (heroes.length !== 4) {{
      throw new Error(`Expected 4 hero characters, found ${{heroes.length}}`);
    }}

    for (const hero of heroes) {{
      const bonkStars = hero.querySelector('.bonk-stars');
      if (bonkStars) {{
        const bsStyle = getComputedStyle(bonkStars);
        if (bsStyle.display !== 'none') {{
          throw new Error(`Bonk stars visible on ${{hero.dataset.char}}`);
        }}
      }}
      const faces = ['.face-idle', '.face-walking', '.face-bonk', '.face-celebrate']
        .map((sel) => hero.querySelector(sel))
        .filter((el) => el && getComputedStyle(el).display !== 'none');
      if (faces.length !== 1) {{
        throw new Error(
          `Expected exactly 1 visible face on ${{hero.dataset.char}}, found ${{faces.length}}`
        );
      }}
    }}

    requestAnimationFrame(() => {{
      requestAnimationFrame(() => {{
        window.__LANDING_READY__ = true;
      }});
    }});
  </script>
</body>
</html>
"""


def make_handler(repo_root: Path, render_html_bytes: bytes) -> type[BaseHTTPRequestHandler]:
    """Build a strictly contained static HTTP handler with an in-memory scene route."""
    root_resolved = repo_root.resolve()

    class LandingRenderHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_GET(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            req_path = unquote(parsed.path)

            if req_path == "/_render_landing.html":
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(render_html_bytes)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(render_html_bytes)
                return

            rel = req_path.lstrip("/")
            if not rel:
                self.send_error(HTTPStatus.NOT_FOUND)
                return

            target = (root_resolved / rel).resolve()
            if not target.is_relative_to(root_resolved) or not target.is_file():
                self.send_error(HTTPStatus.NOT_FOUND)
                return

            data = target.read_bytes()
            mime = MIME_TYPES.get(target.suffix.lower(), "application/octet-stream")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

    return LandingRenderHandler


CANONICAL_WIDTH = 1200
CANONICAL_HEIGHT = 896


def render_landing_image(
    output_path: Path,
    *,
    width: int = CANONICAL_WIDTH,
    height: int = CANONICAL_HEIGHT,
    scale: int = 2,
    quality: int = 91,
) -> dict[str, Any]:
    """Render the canonical 1200x896 scene in Playwright and scale cleanly to (width, height)."""
    render_html_bytes = build_render_html(CANONICAL_WIDTH, CANONICAL_HEIGHT).encode("utf-8")
    handler_cls = make_handler(REPO_ROOT, render_html_bytes)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    console_errors: list[str] = []
    page_errors: list[str] = []
    http_errors: list[str] = []
    blocked_external: list[str] = []

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": CANONICAL_WIDTH, "height": CANONICAL_HEIGHT},
                device_scale_factor=scale,
            )
            page = context.new_page()

            def route_guard(route: Any) -> None:
                url = route.request.url
                parsed = urlparse(url)
                if parsed.scheme == "data":
                    route.continue_()
                    return
                if parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost") and parsed.port == port:
                    route.continue_()
                    return
                blocked_external.append(url)
                route.abort()

            page.route("**/*", route_guard)
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "response",
                lambda res: http_errors.append(f"{res.status} {res.url}") if res.status >= 400 else None,
            )

            try:
                page.goto(f"http://127.0.0.1:{port}/_render_landing.html", wait_until="load")
                try:
                    page.wait_for_function("() => window.__LANDING_READY__ === true", timeout=10_000)
                except Exception as exc:
                    raise RuntimeError(
                        f"Render timed out waiting for __LANDING_READY__: {exc}; "
                        f"page_errors={page_errors}, console_errors={console_errors}, "
                        f"http_errors={http_errors}, blocked={blocked_external}"
                    ) from exc

                if blocked_external:
                    raise RuntimeError(f"Blocked external requests during offline render: {blocked_external}")
                if page_errors:
                    raise RuntimeError(f"Page errors during render: {page_errors}")
                if console_errors:
                    raise RuntimeError(f"Console errors during render: {console_errors}")
                if http_errors:
                    raise RuntimeError(f"HTTP errors during render: {http_errors}")

                png_bytes = page.screenshot(type="png", full_page=False)
            finally:
                page.close()
                context.close()
                browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)

    # Decode canonical supersampled PNG, resize cleanly to requested (width, height), and write atomically
    with Image.open(io.BytesIO(png_bytes)) as raw_img:
        expected_raw = (CANONICAL_WIDTH * scale, CANONICAL_HEIGHT * scale)
        if raw_img.size != expected_raw:
            raise RuntimeError(f"Expected raw screenshot {expected_raw}, got {raw_img.size}")
        rgb_img = raw_img.convert("RGB")
        if rgb_img.size == (width, height):
            final_img = rgb_img
        else:
            final_img = rgb_img.resize((width, height), Image.Resampling.LANCZOS)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_fd, tmp_name = tempfile.mkstemp(
        prefix=".render_landing_",
        suffix=".jpg",
        dir=str(output_path.parent),
    )
    os.close(tmp_fd)
    tmp_path = Path(tmp_name)

    try:
        final_img.save(
            tmp_path,
            format="JPEG",
            quality=quality,
            subsampling=0,
            optimize=True,
            progressive=False,
        )
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, output_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise

    # Two-pass Pillow self-verification
    with Image.open(output_path) as img_verify:
        if img_verify.format != "JPEG":
            raise RuntimeError(f"Unexpected format in pass 1: {img_verify.format}")
        img_verify.verify()

    with Image.open(output_path) as img_check:
        img_check.load()
        fmt = img_check.format
        mode = img_check.mode
        size = img_check.size
        progressive = bool(img_check.info.get("progressive", False))
        stat = ImageStat.Stat(img_check)
        mean_rgb = [round(v, 1) for v in stat.mean]
        stddev_rgb = [round(v, 1) for v in stat.stddev]
        entropy = round(img_check.entropy(), 3)

    file_bytes = output_path.stat().st_size
    aspect_ratio = round(size[0] / size[1], 4)

    if fmt != "JPEG":
        raise RuntimeError(f"Expected JPEG format, got {fmt}")
    if mode != "RGB":
        raise RuntimeError(f"Expected RGB mode, got {mode}")
    if size != (width, height):
        raise RuntimeError(f"Expected size {(width, height)}, got {size}")
    if progressive:
        raise RuntimeError("Expected baseline DCT JPEG (progressive=False)")
    min_expected_bytes = 2_000 if (width * height) < 200_000 else 10_000
    if file_bytes <= min_expected_bytes:
        raise RuntimeError(f"Rendered JPEG too small: {file_bytes} bytes")

    return {
        "output": str(output_path),
        "format": fmt,
        "mode": mode,
        "size": size,
        "aspect_ratio": aspect_ratio,
        "progressive": progressive,
        "bytes": file_bytes,
        "mean_rgb": mean_rgb,
        "stddev_rgb": stddev_rgb,
        "entropy": entropy,
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Render the 1200x896 (4:3) Little Steps Maze landing JPEG offline."
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Output JPEG path (default: {DEFAULT_OUTPUT})",
    )
    parser.add_argument(
        "--quality",
        type=int,
        default=91,
        help="JPEG quality 1..95 (default: 91)",
    )
    parser.add_argument("--width", type=int, default=1200, help="Output width (default: 1200)")
    parser.add_argument("--height", type=int, default=896, help="Output height (default: 896)")
    parser.add_argument("--scale", type=int, default=2, help="Supersample factor (default: 2)")
    args = parser.parse_args(argv)
    if not (1 <= args.quality <= 95):
        parser.error("--quality must be between 1 and 95")
    if args.width < 100 or args.height < 100:
        parser.error("--width and --height must be >= 100")
    if args.scale < 1 or args.scale > 4:
        parser.error("--scale must be between 1 and 4")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    stats = render_landing_image(
        args.output.resolve(),
        width=args.width,
        height=args.height,
        scale=args.scale,
        quality=args.quality,
    )
    print(
        f"Rendered {stats['output']} | {stats['format']} {stats['mode']} "
        f"{stats['size'][0]}x{stats['size'][1]} (ratio={stats['aspect_ratio']}) | "
        f"progressive={stats['progressive']} | {stats['bytes']:,} bytes | "
        f"mean_rgb={stats['mean_rgb']} stddev_rgb={stats['stddev_rgb']} entropy={stats['entropy']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
