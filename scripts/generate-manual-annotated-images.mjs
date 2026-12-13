import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const SCREENS_DIR = path.join(ROOT, "docs", "assets", "manual", "screens");
const COORDS_FILE = path.join(ROOT, "docs", "assets", "manual", "callout-coords.json");
const OUT_DIR = path.join(ROOT, "docs", "assets", "manual");

if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

const DIGIT_BITMAPS = {
  1: ["  #  ", " ##  ", "  #  ", "  #  ", "  #  ", "  #  ", " ### "],
  2: [" ### ", "#   #", "    #", "  ## ", " #   ", "#    ", "#####"],
  3: ["#### ", "    #", "   # ", " ##  ", "   # ", "#   #", " ### "],
  4: ["#   #", "#   #", "#   #", "#####", "    #", "    #", "    #"],
  5: ["#####", "#    ", "#### ", "    #", "    #", "#   #", " ### "],
  6: [" ### ", "#    ", "#### ", "#   #", "#   #", "#   #", " ### "],
};

function setPixel(png, x, y, r, g, b, a = 255) {
  if (x < 0 || x >= png.width || y < 0 || y >= png.height) return;
  const idx = (png.width * y + x) << 2;
  if (a === 255) {
    png.data[idx] = r;
    png.data[idx + 1] = g;
    png.data[idx + 2] = b;
    png.data[idx + 3] = 255;
  } else {
    const alpha = a / 255;
    png.data[idx] = Math.round(r * alpha + png.data[idx] * (1 - alpha));
    png.data[idx + 1] = Math.round(g * alpha + png.data[idx + 1] * (1 - alpha));
    png.data[idx + 2] = Math.round(b * alpha + png.data[idx + 2] * (1 - alpha));
    png.data[idx + 3] = 255;
  }
}

function drawLine(png, x0, y0, x1, y1, r, g, b, thickness = 4) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  const nx = -dy / len;
  const ny = dx / len;
  const half = thickness / 2;
  const steps = Math.ceil(len * 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + dx * t;
    const py = y0 + dy * t;
    for (let w = -half; w <= half; w += 0.5) {
      setPixel(png, Math.round(px + nx * w), Math.round(py + ny * w), r, g, b);
    }
  }
}

function fillTriangle(png, x0, y0, x1, y1, x2, y2, r, g, b) {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(png.width - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(png.height - 1, Math.ceil(Math.max(y0, y1, y2)));

  function edge(ax, ay, bx, by, cx, cy) {
    return (cx - ax) * (by - ay) - (cy - ay) * (bx - ax);
  }

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = edge(x1, y1, x2, y2, x, y);
      const w1 = edge(x2, y2, x0, y0, x, y);
      const w2 = edge(x0, y0, x1, y1, x, y);
      if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) {
        setPixel(png, x, y, r, g, b);
      }
    }
  }
}

function drawArrow(png, fromX, fromY, toX, toY, color = [220, 38, 38], thickness = 5, headSize = 20) {
  // Shadow
  drawLine(png, fromX, fromY + 2, toX, toY + 2, 0, 0, 0, thickness + 2);
  // Shaft
  drawLine(png, fromX, fromY, toX, toY, color[0], color[1], color[2], thickness);

  // Arrowhead pointing at (toX, toY)
  const angle = Math.atan2(toY - fromY, toX - fromX);
  const leftX = toX - headSize * Math.cos(angle - Math.PI / 5.5);
  const leftY = toY - headSize * Math.sin(angle - Math.PI / 5.5);
  const rightX = toX - headSize * Math.cos(angle + Math.PI / 5.5);
  const rightY = toY - headSize * Math.sin(angle + Math.PI / 5.5);

  fillTriangle(png, toX, toY, leftX, leftY, rightX, rightY, color[0], color[1], color[2]);
}

function drawHighlightBox(png, x, y, w, h, color = [21, 128, 61], strokeWidth = 4, fillAlpha = 35) {
  // Translucent tinted fill
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      setPixel(png, px, py, color[0], color[1], color[2], fillAlpha);
    }
  }
  // Border lines
  for (let i = 0; i < strokeWidth; i++) {
    drawLine(png, x, y + i, x + w, y + i, color[0], color[1], color[2], 1);
    drawLine(png, x, y + h - i, x + w, y + h - i, color[0], color[1], color[2], 1);
    drawLine(png, x + i, y, x + i, y + h, color[0], color[1], color[2], 1);
    drawLine(png, x + w - i, y, x + w - i, y + h, color[0], color[1], color[2], 1);
  }
}

function drawBadge(png, cx, cy, r, num, bgColor = [220, 38, 38]) {
  // Shadow
  for (let dy = -r - 4; dy <= r + 4; dy++) {
    for (let dx = -r - 4; dx <= r + 4; dx++) {
      if (Math.hypot(dx, dy - 2) <= r + 2) setPixel(png, cx + dx, cy + dy, 0, 0, 0, 90);
    }
  }
  // White outer ring
  for (let dy = -r - 3; dy <= r + 3; dy++) {
    for (let dx = -r - 3; dx <= r + 3; dx++) {
      if (Math.hypot(dx, dy) <= r + 3) setPixel(png, cx + dx, cy + dy, 255, 255, 255);
    }
  }
  // Colored badge fill
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.hypot(dx, dy) <= r) setPixel(png, cx + dx, cy + dy, bgColor[0], bgColor[1], bgColor[2]);
    }
  }
  // Scaled bitmap digit
  const rows = DIGIT_BITMAPS[num];
  if (!rows) return;
  const scale = 3;
  const w = 5 * scale;
  const h = 7 * scale;
  const startX = Math.round(cx - w / 2);
  const startY = Math.round(cy - h / 2);
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < rows[row].length; col++) {
      if (rows[row][col] === "#") {
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            setPixel(png, startX + col * scale + sx, startY + row * scale + sy, 255, 255, 255);
          }
        }
      }
    }
  }
}

const measuredCoords = fs.existsSync(COORDS_FILE)
  ? JSON.parse(fs.readFileSync(COORDS_FILE, "utf8"))
  : {};

function coordsFor(baseImage, fallbackCallouts, overrides = {}) {
  const measured = Array.isArray(measuredCoords[baseImage]) ? measuredCoords[baseImage] : [];
  if (measured.length === 0) return fallbackCallouts;
  const byNum = new Map(measured.map((item) => [item.num, item]));
  for (const [k, v] of Object.entries(overrides)) {
    if (v) byNum.set(Number(k), { num: Number(k), ...v });
  }
  for (const fb of fallbackCallouts) {
    if (!byNum.has(fb.num)) byNum.set(fb.num, fb);
  }
  return [...byNum.values()].sort((a, b) => a.num - b.num);
}

const FIGURES = [
  {
    outFile: "fig-02-setup-annotated.png",
    baseImage: "05-initial-setup-step1-account.png",
    callouts: coordsFor("05-initial-setup-step1-account.png", []),
  },
  {
    outFile: "fig-02b-setup-2fa-annotated.png",
    baseImage: "06-initial-setup-step2-2fa-qr.png",
    callouts: coordsFor("06-initial-setup-step2-2fa-qr.png", []),
  },
  {
    outFile: "fig-04-login-annotated.png",
    baseImage: "08-login-superadmin.png",
    callouts: coordsFor("08-login-superadmin.png", []),
  },
  {
    outFile: "fig-05-kiosk-annotated.png",
    baseImage: "12-kiosk-report-incident.png",
    callouts: coordsFor("12-kiosk-report-incident.png", [
      { num: 3, box: [730, 540, 330, 56], from: [1135, 568], to: [1064, 568] },
      { num: 4, box: [996, 786, 94, 48], from: [1155, 810], to: [1094, 810] },
    ]),
  },
  {
    outFile: "fig-05-qr-upload-annotated.png",
    baseImage: "13-p2p-qr-waiting-modal.png",
    callouts: coordsFor("13-p2p-qr-waiting-modal.png", []),
  },
  {
    outFile: "fig-06-superadmin-dash-annotated.png",
    baseImage: "16-superadmin-dashboard.png",
    callouts: coordsFor("16-superadmin-dashboard.png", []),
  },
  {
    outFile: "fig-06-subadmin-dash-annotated.png",
    baseImage: "21-subadmin-department-dashboards.png",
    callouts: [
      { num: 1, box: [98, 92, 310, 44], from: [480, 114], to: [412, 114] },
      { num: 2, box: [98, 174, 1316, 206], from: [756, 138], to: [756, 170] },
      { num: 3, box: [98, 396, 1316, 226], from: [756, 680], to: [756, 626] },
      { num: 4, box: [8, 128, 60, 320], from: [130, 288], to: [72, 288] },
    ],
  },
  {
    outFile: "fig-07-student-roster-annotated.png",
    baseImage: "22-department-roster.png",
    callouts: coordsFor(
      "22-department-roster.png",
      [{ num: 4, box: [1285, 96, 128, 42], from: [1349, 64], to: [1349, 92] }],
      {
        2: { box: [784, 96, 354, 42], from: [961, 64], to: [961, 92] },
        3: { box: [101, 283, 974, 210], from: [588, 560], to: [588, 497] },
      },
    ),
  },
  {
    outFile: "fig-08-violations-annotated.png",
    baseImage: "25-student-violations-workspace.png",
    callouts: coordsFor("25-student-violations-workspace.png", [], {
      3: { box: [101, 322, 974, 460], from: [588, 257], to: [588, 318] },
    }),
  },
  {
    outFile: "fig-08-investigations-annotated.png",
    baseImage: "29-investigation-report-workflow.png",
    callouts: coordsFor("29-investigation-report-workflow.png", []),
  },
  {
    outFile: "fig-08-resolved-goodmoral-annotated.png",
    baseImage: "31-good-moral-certificates.png",
    callouts: coordsFor("31-good-moral-certificates.png", [], {
      2: { box: [101, 508, 974, 340], from: [588, 443], to: [588, 504] },
    }),
  },
  {
    outFile: "fig-09-handbook-annotated.png",
    baseImage: "32-student-handbook-offenses.png",
    callouts: [
      { num: 1, box: [96, 166, 480, 42], from: [336, 134], to: [336, 162] },
      { num: 2, box: [96, 232, 1320, 62], from: [756, 348], to: [756, 298] },
      { num: 3, box: [1174, 96, 240, 42], from: [1096, 117], to: [1170, 117] },
      { num: 4, box: [1154, 166, 260, 40], from: [1076, 186], to: [1150, 186] },
    ],
  },
  {
    outFile: "fig-10-settings-users-annotated.png",
    baseImage: "34-user-management-governance.png",
    callouts: [
      { num: 1, box: [1316, 94, 98, 42], from: [1240, 115], to: [1312, 115] },
      { num: 2, box: [98, 166, 860, 42], from: [528, 126], to: [528, 162] },
      { num: 3, box: [98, 224, 886, 404], from: [540, 676], to: [540, 632] },
      { num: 4, box: [1006, 224, 408, 420], from: [930, 434], to: [1002, 434] },
    ],
  },
  {
    outFile: "fig-11-audit-backups-annotated.png",
    baseImage: "37-activity-audit-log-chain.png",
    callouts: [
      { num: 1, box: [98, 174, 494, 42], from: [345, 136], to: [345, 170] },
      { num: 2, box: [98, 228, 920, 600], from: [558, 864], to: [558, 832] },
      { num: 3, box: [1144, 94, 270, 44], from: [1068, 116], to: [1140, 116] },
      { num: 4, box: [1034, 164, 380, 420], from: [960, 374], to: [1030, 374] },
    ],
  },
];

async function main() {
  console.log(`Starting automated diagram annotation for ${FIGURES.length} figures...`);
  for (const fig of FIGURES) {
    const srcPath = path.join(SCREENS_DIR, fig.baseImage);
    const destPath = path.join(OUT_DIR, fig.outFile);
    if (!fs.existsSync(srcPath)) {
      console.warn(`[WARN] Source image missing: ${srcPath}`);
      continue;
    }

    const png = PNG.sync.read(fs.readFileSync(srcPath));

    for (const c of fig.callouts) {
      if (c.box) {
        drawHighlightBox(png, c.box[0], c.box[1], c.box[2], c.box[3], [21, 128, 61], 4, 30);
      }
      if (c.from && c.to) {
        drawArrow(png, c.from[0], c.from[1], c.to[0], c.to[1], [220, 38, 38], 5, 20);
      }
      if (c.from) {
        drawBadge(png, c.from[0], c.from[1], 24, c.num, [220, 38, 38]);
      }
    }

    const buffer = PNG.sync.write(png);
    fs.writeFileSync(destPath, buffer);
    console.log(`Generated: ${fig.outFile} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }
  console.log("All annotated diagrams successfully generated!");
}

main().catch((err) => {
  console.error("Failed to generate manual diagrams:", err);
  process.exit(1);
});
