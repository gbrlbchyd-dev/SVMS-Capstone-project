import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const BRAIN_DIR = "C:\\Users\\abbat\\.gemini\\antigravity\\brain\\5a04cbad-c221-41a4-8848-3d59ba15ac82";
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

const FIGURES = [
  {
    outFile: "fig-02-setup-annotated.png",
    baseImage: "verify_associate_step2.png",
    callouts: [
      { num: 1, box: [480, 260, 400, 60], from: [380, 240], to: [480, 280] },
      { num: 2, box: [480, 360, 400, 60], from: [380, 380], to: [480, 390] },
      { num: 3, box: [950, 240, 360, 280], from: [1380, 300], to: [1310, 320] },
      { num: 4, box: [950, 560, 360, 50], from: [1380, 580], to: [1310, 580] },
    ],
  },
  {
    outFile: "fig-04-login-annotated.png",
    baseImage: "elevated_login_1920.png",
    callouts: [
      { num: 1, box: [730, 200, 440, 55], from: [580, 210], to: [730, 225] },
      { num: 2, box: [730, 280, 440, 110], from: [580, 320], to: [730, 330] },
      { num: 3, box: [730, 410, 440, 80], from: [580, 440], to: [730, 445] },
      { num: 4, box: [1030, 385, 140, 30], from: [1240, 370], to: [1170, 395] },
      { num: 5, box: [730, 510, 440, 50], from: [1240, 530], to: [1170, 535] },
    ],
  },
  {
    outFile: "fig-05-kiosk-annotated.png",
    baseImage: "qa_report_incident.png",
    callouts: [
      { num: 1, box: [460, 220, 360, 45], from: [340, 215], to: [460, 235] },
      { num: 2, box: [460, 310, 480, 75], from: [340, 335], to: [460, 345] },
      { num: 3, box: [980, 310, 480, 75], from: [1540, 320], to: [1460, 345] },
      { num: 4, box: [460, 420, 1000, 200], from: [340, 480], to: [460, 500] },
    ],
  },
  {
    outFile: "fig-05-qr-upload-annotated.png",
    baseImage: "verify_p2p_multi_modal.png",
    callouts: [
      { num: 1, box: [540, 280, 280, 280], from: [420, 380], to: [540, 410] },
      { num: 2, box: [860, 310, 320, 70], from: [1250, 320], to: [1180, 340] },
      { num: 3, box: [860, 410, 320, 160], from: [1250, 460], to: [1180, 470] },
      { num: 4, box: [1020, 600, 160, 45], from: [1250, 620], to: [1180, 620] },
    ],
  },
  {
    outFile: "fig-06-superadmin-dash-annotated.png",
    baseImage: "verify_cards_superadmin_1920.png",
    callouts: [
      { num: 1, box: [1400, 70, 240, 40], from: [1720, 60], to: [1640, 85] },
      { num: 2, box: [280, 140, 1360, 150], from: [160, 190], to: [280, 210] },
      { num: 3, box: [280, 320, 660, 340], from: [160, 440], to: [280, 460] },
      { num: 4, box: [980, 320, 660, 340], from: [1720, 440], to: [1640, 460] },
    ],
  },
  {
    outFile: "fig-06-subadmin-dash-annotated.png",
    baseImage: "verify_cards_elemdash_1920.png",
    callouts: [
      { num: 1, box: [290, 80, 1340, 60], from: [160, 95], to: [290, 110] },
      { num: 2, box: [290, 160, 1340, 130], from: [160, 210], to: [290, 220] },
      { num: 3, box: [290, 320, 880, 380], from: [160, 480], to: [290, 500] },
      { num: 4, box: [30, 120, 220, 460], from: [80, 620], to: [140, 560] },
    ],
  },
  {
    outFile: "fig-07-student-roster-annotated.png",
    baseImage: "verify_1920_roster_elementary.png",
    callouts: [
      { num: 1, box: [300, 130, 440, 45], from: [180, 135], to: [300, 150] },
      { num: 2, box: [770, 130, 420, 45], from: [980, 60], to: [980, 130] },
      { num: 3, box: [1360, 130, 260, 45], from: [1700, 135], to: [1620, 150] },
      { num: 4, box: [300, 200, 1320, 450], from: [180, 380], to: [300, 400] },
    ],
  },
  {
    outFile: "fig-08-violations-annotated.png",
    baseImage: "verify_sv_super.png",
    callouts: [
      { num: 1, box: [260, 110, 520, 45], from: [140, 115], to: [260, 130] },
      { num: 2, box: [1260, 110, 220, 45], from: [1560, 115], to: [1480, 130] },
      { num: 3, box: [260, 180, 1220, 420], from: [140, 350], to: [260, 370] },
      { num: 4, box: [1020, 110, 220, 45], from: [1130, 50], to: [1130, 110] },
    ],
  },
  {
    outFile: "fig-08-investigations-annotated.png",
    baseImage: "verify_inv_super.png",
    callouts: [
      { num: 1, box: [260, 110, 440, 45], from: [140, 115], to: [260, 130] },
      { num: 2, box: [260, 180, 1220, 360], from: [140, 320], to: [260, 340] },
      { num: 3, box: [1260, 110, 220, 45], from: [1560, 115], to: [1480, 130] },
      { num: 4, box: [1020, 560, 460, 45], from: [1250, 650], to: [1250, 605] },
    ],
  },
  {
    outFile: "fig-08-resolved-goodmoral-annotated.png",
    baseImage: "verify_good_moral_1920.png",
    callouts: [
      { num: 1, box: [300, 125, 420, 45], from: [180, 130], to: [300, 145] },
      { num: 2, box: [300, 200, 1320, 380], from: [180, 340], to: [300, 360] },
      { num: 3, box: [1180, 125, 200, 45], from: [1460, 80], to: [1360, 125] },
      { num: 4, box: [1400, 125, 220, 45], from: [1700, 130], to: [1620, 145] },
    ],
  },
  {
    outFile: "fig-09-handbook-annotated.png",
    baseImage: "verify_handbook_super_paged.png",
    callouts: [
      { num: 1, box: [260, 110, 560, 45], from: [140, 115], to: [260, 130] },
      { num: 2, box: [260, 180, 1220, 440], from: [140, 360], to: [260, 380] },
      { num: 3, box: [1180, 110, 140, 45], from: [1250, 50], to: [1250, 110] },
      { num: 4, box: [1340, 110, 140, 45], from: [1560, 115], to: [1480, 130] },
    ],
  },
  {
    outFile: "fig-10-settings-users-annotated.png",
    baseImage: "elevated_settings_users_1920.png",
    callouts: [
      { num: 1, box: [1360, 110, 260, 45], from: [1700, 115], to: [1620, 130] },
      { num: 2, box: [300, 200, 1320, 420], from: [180, 360], to: [300, 380] },
      { num: 3, box: [1200, 240, 180, 40], from: [1480, 245], to: [1380, 255] },
      { num: 4, box: [300, 640, 360, 45], from: [180, 645], to: [300, 660] },
    ],
  },
  {
    outFile: "fig-11-audit-backups-annotated.png",
    baseImage: "elevated_activitylog_1920.png",
    callouts: [
      { num: 1, box: [300, 110, 380, 45], from: [180, 115], to: [300, 130] },
      { num: 2, box: [700, 110, 420, 45], from: [910, 50], to: [910, 110] },
      { num: 3, box: [1200, 110, 200, 45], from: [1460, 75], to: [1380, 115] },
      { num: 4, box: [1420, 110, 200, 45], from: [1700, 115], to: [1620, 130] },
    ],
  },
];

async function main() {
  console.log(`Starting automated diagram annotation for ${FIGURES.length} figures...`);
  for (const fig of FIGURES) {
    const srcPath = path.join(BRAIN_DIR, fig.baseImage);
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
