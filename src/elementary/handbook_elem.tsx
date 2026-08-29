import {
  useState,
  useRef,
  useMemo,
  isValidElement,
  cloneElement,
  Fragment,
  type ReactNode,
} from "react";
import marcellinoLogo from "../marcellino.png";
import alaminosLogo from "../alaminos.png";
import ElementarySideMenu from "./ElementarySideMenu";

const css = `
  @import url('https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Crimson+Pro:wght@400;600;700&display=swap');

  * { 
    margin: 0;
    padding: 0;
    box-sizing: border-box; 
  }

  body {
    background: #efefef;
    font-family: Arial, sans-serif;
  }

  /* ── GLOBAL LAYOUT WRAPPERS ── */
  .app-container {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 100vh;
    background: #efefef;
  }

  /* ── TOP GREEN HEADER BANNER ── */
  .top-header-banner {
    width: 100%;
    height: 50px;
    background: #045d08;
    border-bottom: 1px solid #033d06;
    position: sticky;
    top: 0;
    z-index: 1000;
  }

  .lower-layout {
    display: flex;
    flex: 1;
    width: 100%;
    position: relative;
  }

  /* ── SIDEBAR (dash.tsx sve- system) ── */
  .sve-sidebar {
    width: 64px;
    background: #ffffff;
    border-right: 1px solid #ddd;
    overflow: hidden;
    transition: width 0.2s ease;
    display: flex;
    flex-direction: column;
    position: sticky;
    top: 50px;
    height: calc(100vh - 50px);
    z-index: 99;
    flex-shrink: 0;
  }

  .sve-sidebar:hover {
    width: 220px;
  }

  .sve-sidebar:not(:hover) .sve-s-item {
    justify-content: center;
    padding: 12px 0;
  }

  .sve-sidebar:hover .sve-s-item {
    justify-content: flex-start;
    padding: 12px 20px;
  }

  .sve-sidebar:not(:hover) .sve-s-label,
  .sve-sidebar:not(:hover) .sve-s-arrow {
    opacity: 0;
    max-width: 0;
    overflow: hidden;
  }

  .sve-sidebar:hover .sve-s-label,
  .sve-sidebar:hover .sve-s-arrow {
    opacity: 1;
    max-width: 400px;
  }

  .sve-sidebar-nav {
    display: flex;
    flex-direction: column;
    padding: 16px 0;
    flex: 1;
  }

  .sve-s-group {
    width: 100%;
    display: flex;
    flex-direction: column;
  }

  .sve-s-item {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 12px 20px;
    background: none;
    border: none;
    color: #333;
    text-decoration: none;
    cursor: pointer;
    transition: 0.15s ease;
    font-size: 14px;
    text-align: left;
  }

  .sve-s-item:hover {
    background: rgba(4,93,8,0.08);
    color: #045d08;
  }

  .sve-s-item.active {
    background: rgba(4,93,8,0.12);
    color: #045d08;
    border-left: 3px solid #045d08;
    font-weight: 600;
  }

  .sve-s-icon {
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: #6b7280;
    font-size: 18px;
  }

  .sve-s-item:hover .sve-s-icon,
  .sve-s-item.active .sve-s-icon {
    color: #045d08;
  }

  .sve-s-label {
    white-space: nowrap;
    display: flex;
    align-items: center;
    gap: 8px;
    transition: opacity 0.2s ease, max-width 0.2s ease;
    width: 100%;
  }

  .sve-s-arrow {
    margin-left: auto;
    font-size: 10px;
    transition: opacity 0.2s ease, max-width 0.2s ease;
  }

  .sve-s-submenu {
    background: rgba(4,93,8,0.05);
    display: flex;
    flex-direction: column;
    width: 100%;
  }

  .sve-s-sub {
    padding: 10px 55px;
    font-size: 13px;
    color: #4b5563;
    cursor: pointer;
    transition: background 0.12s, color 0.12s;
  }

  .sve-s-sub:hover {
    background: rgba(4,93,8,0.08);
    color: #045d08;
  }

  .sve-s-sub.active-sub {
    background: rgba(4,93,8,0.08);
    color: #045d08;
    font-weight: 600;
  }

  .sve-sidebar-bottom {
    margin-top: auto;
    padding-bottom: 10px;
  }

  /* MAIN CONTENT LAYOUT AREA */
  .main-content {
    flex: 1;
    min-width: 0;
    padding-bottom: 40px;
  }

  /* ── HANDBOOK CANVAS WRAPPER ── */
  .hb-wrap {
    font-family: 'EB Garamond', 'Times New Roman', serif;
    color: #111;
    max-width: 720px;
    margin: 30px auto;
    perspective: 1800px;
    width: 95%;
  }

  /* ── SEARCH BAR ── */
  .hb-search-wrap {
    position: sticky;
    top: 60px;
    z-index: 200;
    margin-bottom: 14px;
    background: #efefef;
    padding: 8px 0 4px;
    transition: box-shadow 0.15s ease;
  }

  .hb-search-wrap.hb-search-stuck {
    box-shadow: 0 6px 14px rgba(0,0,0,0.08);
  }

  .hb-search-input {
    width: 100%;
    padding: 11px 42px 11px 16px;
    border: 1px solid #c8d8c8;
    border-radius: 8px;
    background: #fff;
    font-family: 'EB Garamond', serif;
    font-size: 14px;
    color: #222;
    outline: none;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .hb-search-input::placeholder {
    color: #999;
    font-style: italic;
  }

  .hb-search-input:focus {
    border-color: #1a4f2a;
    box-shadow: 0 0 0 3px rgba(26,79,42,0.1);
  }

  .hb-search-icon {
    position: absolute;
    right: 14px;
    top: 50%;
    transform: translateY(-50%);
    color: #8a9c8a;
    display: flex;
    pointer-events: none;
  }

  .hb-search-clear {
    position: absolute;
    right: 12px;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    color: #8a9c8a;
    font-size: 16px;
    cursor: pointer;
    line-height: 1;
    padding: 4px;
  }

  .hb-search-clear:hover {
    color: #1a4f2a;
  }

  .hb-search-results {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    background: #fff;
    border: 1px solid #c8d8c8;
    border-radius: 8px;
    box-shadow: 0 10px 26px rgba(0,0,0,0.1);
    max-height: 280px;
    overflow-y: auto;
    z-index: 60;
  }

  .hb-search-result {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 10px 14px;
    cursor: pointer;
    border-bottom: 1px solid #f0f0f0;
  }

  .hb-search-result:last-child {
    border-bottom: none;
  }

  .hb-search-result:hover {
    background: #f0f7f2;
  }

  .hb-search-result-tag {
    font-size: 10px;
    font-weight: 700;
    color: #1a4f2a;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    flex-shrink: 0;
  }

  .hb-search-result-title {
    font-size: 13.5px;
    color: #222;
  }

  .hb-search-highlight {
    background: #ffe58a;
    color: #1a4f2a;
    font-weight: 700;
    border-radius: 2px;
    padding: 0 1px;
  }

  .hb-search-empty {
    padding: 14px;
    font-size: 13px;
    color: #999;
    font-style: italic;
  }

  .hb-scene {
    perspective: 1400px;
    perspective-origin: center center;
    position: relative;
    height: 720px; 
  }

  .hb-page-under {
    position: absolute;
    inset: 0;
    z-index: 0;
  }
  
  .hb-page-under .hb-page {
    box-shadow: 0 2px 12px rgba(0,0,0,0.07);
  }

  .hb-page-top {
    position: absolute; 
    inset: 0;
    z-index: 1;
    will-change: transform;
  }

  .hb-page {
    background: #fff;
    border: 0.5px solid #ccc;
    border-radius: 10px;
    padding: 2rem 2.5rem 1.5rem;
    box-shadow: 0 2px 12px rgba(0,0,0,0.07);
    transform-style: preserve-3d;
    backface-visibility: hidden;
    height: 100%; 
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  @keyframes bookTurnOut {
    0%   { transform: rotateY(0deg);    box-shadow:  4px 0 18px rgba(0,0,0,0.12); }
    40%  { transform: rotateY(-70deg);  box-shadow: -8px 0 32px rgba(0,0,0,0.28); }
    100% { transform: rotateY(-180deg); box-shadow: none; }
  }

  @keyframes bookTurnOut-prev {
    0%   { transform: rotateY(0deg);   box-shadow: -4px 0 18px rgba(0,0,0,0.12); }
    40%  { transform: rotateY(70deg);  box-shadow:  8px 0 32px rgba(0,0,0,0.28); }
    100% { transform: rotateY(180deg); box-shadow: none; }
  }

  .hb-page-top.flip-out-next .hb-page {
    animation: bookTurnOut      0.52s cubic-bezier(0.4,0,0.6,1) forwards;
    transform-origin: left center;
  }
  .hb-page-top.flip-out-prev .hb-page {
    animation: bookTurnOut-prev 0.52s cubic-bezier(0.4,0,0.6,1) forwards;
    transform-origin: right center;
  }

  /* ── LETTERHEAD ── */
  .hb-letterhead {
    display: flex; align-items: center; justify-content: space-between;
    border-bottom: 3px double #1a4f2a; padding-bottom: 14px; margin-bottom: 18px;
    flex-shrink: 0;
  }
  .hb-lh-logo  { width: 62px; height: 62px; flex-shrink: 0; }
  .hb-lh-center { text-align: center; flex: 1; padding: 0 12px; }
  .hb-lh-school { font-size: 14px; font-weight: 700; color: #1a4f2a; font-style: italic; margin: 0; }
  .hb-lh-addr   { font-size: 11px; color: #555; font-style: italic; margin: 2px 0 0; }

  /* ── CONTENT SCROLL AREA ── */
  .hb-content { 
    flex: 1;
    overflow-y: auto; 
    padding-right: 8px; 
    margin-bottom: 12px;
  }
  
  .hb-content::-webkit-scrollbar { width: 5px; }
  .hb-content::-webkit-scrollbar-track { background: transparent; }
  .hb-content::-webkit-scrollbar-thumb { background: #c8d8c8; border-radius: 10px; }
  .hb-content::-webkit-scrollbar-thumb:hover { background: #1a4f2a; }

  .hb-sec-tag   { font-size: 11px; font-weight: 700; color: #fff; background: #1a4f2a; padding: 2px 10px; border-radius: 3px; display: inline-block; margin-bottom: 6px; letter-spacing: .06em; }
  .hb-sec-title { font-size: 14px; font-weight: 700; color: #1a4f2a; margin: 0 0 8px; }
  .hb-pol-title { font-size: 13.5px; font-weight: 700; color: #1a4f2a; margin: 0 0 8px; }
  .hb-sub-title { font-size: 12.5px; font-weight: 700; color: #222; margin: 14px 0 5px; border-left: 3px solid #1a4f2a; padding-left: 9px; }
  .hb-body-p    { font-size: 12px; line-height: 1.78; color: #222; margin-bottom: 9px; text-align: justify; }
  .hb-divider   { border: none; border-top: 1px solid #c8d8c8; margin: 14px 0; }
  .hb-callout   { background: #f0f7f2; border-left: 4px solid #1a4f2a; padding: 9px 14px; margin-bottom: 14px; border-radius: 0 4px 4px 0; }
  .hb-callout p { font-size: 12.5px; line-height: 1.65; margin: 0; color: #222; }

  .hb-offense-box   { border: 1px solid #e5b800; background: #fffbeb; border-radius: 5px; padding: 10px 14px; margin: 8px 0; }
  .hb-offense-label { font-size: 10.5px; font-weight: 700; color: #856400; letter-spacing: .09em; text-transform: uppercase; margin-bottom: 7px; }
  .hb-major-box     { border: 1px solid #ed8936; background: #fffaf0; border-radius: 5px; padding: 10px 14px; margin: 8px 0; }
  .hb-major-label   { font-size: 10.5px; font-weight: 700; color: #7b341e; letter-spacing: .09em; text-transform: uppercase; margin-bottom: 7px; }
  .hb-grave-box     { border: 1px solid #e53e3e; background: #fff5f5; border-radius: 5px; padding: 10px 14px; margin: 8px 0; }
  .hb-grave-label   { font-size: 10.5px; font-weight: 700; color: #9b1c1c; letter-spacing: .09em; text-transform: uppercase; margin-bottom: 7px; }

  .hb-item    { font-size: 12px; color: #333; line-height: 1.65; display: flex; gap: 6px; margin-bottom: 5px; }
  .hb-num     { font-weight: 700; color: #1a4f2a; min-width: 20px; }
  .hb-sub-item { font-size: 11.5px; color: #444; line-height: 1.6; display: flex; gap: 6px; margin-bottom: 4px; padding-left: 16px; }
  .hb-sub-num  { min-width: 28px; color: #666; }

  .hb-penalty       { background: #f0f7f2; border: 1px solid #c8d8c8; border-radius: 5px; padding: 9px 13px; margin-top: 10px; }
  .hb-penalty-title { font-weight: 700; color: #1a4f2a; margin-bottom: 5px; font-size: 11.5px; }
  .hb-penalty-row   { display: flex; gap: 8px; font-size: 11.5px; margin-bottom: 3px; color: #333; }
  .hb-penalty-off   { font-weight: 700; min-width: 90px; }

  /* ── FOOTER NAV ── */
  .hb-footer-area {
    margin-top: auto; 
    padding-top: 10px;
    border-top: 1px solid #c8d8c8;
    flex-shrink: 0;
  }
  .hb-footer-meta {
    display: flex; justify-content: space-between; align-items: center;
    margin-bottom: 12px;
  }
  .hb-footer-txt { font-size: 10.5px; color: #888; font-style: italic; }
  .hb-footer-pg  { font-size: 10.5px; color: #888; font-style: italic; }

  .hb-nav {
    display: flex; align-items: center; justify-content: space-between;
  }
  .hb-nav-btn {
    background: #1a4f2a; color: #fff; border: none;
    padding: 8px 22px; border-radius: 5px; font-size: 13px;
    cursor: pointer; font-family: 'EB Garamond', serif;
    letter-spacing: .04em;
    transition: background .18s, transform .12s, box-shadow .12s;
    box-shadow: 0 2px 6px rgba(26,79,42,0.18);
  }
  .hb-nav-btn:hover:not(:disabled) { background: #13391e; transform: translateY(-1px); box-shadow: 0 4px 10px rgba(26,79,42,0.28); }
  .hb-nav-btn:active:not(:disabled) { transform: translateY(0); box-shadow: 0 1px 4px rgba(26,79,42,0.18); }
  .hb-nav-btn:disabled { background: #bbb; cursor: default; box-shadow: none; }

  .hb-dots { display: flex; gap: 7px; align-items: center; }
  .hb-dot {
    width: 8px; height: 8px; border-radius: 50%;
    background: #d0ddd0; border: 1.5px solid #b0c8b0;
    transition: background .2s, transform .2s, border-color .2s;
    cursor: pointer;
  }
  .hb-dot:hover { background: #8ab08a; border-color: #6a906a; }
  .hb-dot.active { background: #1a4f2a; transform: scale(1.35); border-color: #1a4f2a; }
`;

// ── BRAND LOGOS ──────────────────────────────────────────────────
const MFMCLogo = () => (
  <img
    src={marcellinoLogo}
    alt="Marcelino Fule Memorial College"
    className="hb-lh-logo"
  />
);

const AlaminosLogo = () => (
  <img src={alaminosLogo} alt="Alaminos, Laguna" className="hb-lh-logo" />
);

const Letterhead = () => (
  <div className="hb-letterhead">
    <MFMCLogo />
    <div className="hb-lh-center">
      <p className="hb-lh-school">Marcelino Fule Memorial College</p>
      <p className="hb-lh-addr">M.H. Del Pilar Street, 1, Alaminos, Laguna</p>
    </div>
    <AlaminosLogo />
  </div>
);

// ── SHARED TEXT LISTS (also used to build the search index) ──────
const lightOffenses = [
  "Non-submission of Letter of Excuse for absence/s or for tardiness.",
  "Non-wearing of current School ID card with authorized ID lace and picture.",
  "Lending and tampering of School ID.",
  "Littering bottles, cans, pieces of paper and other disposable materials; eating or spitting in classrooms, lobbies, corridors and other places.",
  "Chewing gum within the campus or in the immediate vicinity of the school.",
  "Loitering in corridors.",
  "Name-calling resulting to irritation/embarrassment and excessive teasing.",
  "Eating inside the classroom during class hours.",
  "Going out of the school campus without permit or out-slip signed by the class adviser.",
  "Unauthorized posting, distributing or disseminating of announcements, posters, leaflets, questionnaires, surveys, streamers or similar materials in the school premises.",
  "Disturbances like running, shouting, loud talking and laughing excessively along corridors; obstruction or interference with normal functioning of classes and school activities.",
  "Bringing pets or endangered species such as Iguana, snakes, except when authorized.",
  `Use of make-up and loud colored accessories; using hair dye and sporting off-beat styles such as "devil's cut", under cut, skin cut, etc.`,
  "Failure to return report cards/confirmation/return slips and other correspondence.",
  "Wearing of earrings: For female who wears more than 1 pair; for male who wears earrings.",
  "Use and charging of cellphones and other electronic gadgets inside the school premises.",
  "Any other cause analogous to the foregoing as may be appropriated by the school.",
];

const majorOffensesA = [
  "Frequent tardiness and absences.",
  "Truancy — six (6) accumulated absences.",
  "Cutting classes (missing 1 or 2 classes without permission though the student is in the school premises).",
  "Smoking especially in classrooms, library, halls, corridors and any restricted areas within the campus.",
  "Bringing in or imbibing or dispensing liquor or any intoxicating beverages; drunkenness or entering the school premises in state of intoxication.",
  "Vandalism — willful destruction of school property including tearing library books or magazines, writing on walls, tables, chairs; breaking glass windows, laboratory equipment, or any electronic gadgets; destroying or tampering with official notices and bulletin board materials.",
];

const cheatingItems = [
  "Changing test questionnaires/answers;",
  "Communicating answers through signs, notes, or electronically;",
  "Exchanging answer sheets;",
  "Copying from another student's test paper;",
  "Allowing another student to copy;",
  `Possession of notes ("codigo") or prohibited materials during exams;`,
  "Talking, standing, or transferring seats without proctor's consent;",
  "Plagiarism in projects, reports, or term papers;",
  "Not citing sources, including internet sources.",
];

const majorOffensesB = [
  "Organizing, joining, or recruiting for any fraternity/sorority unauthorized by the school, or any subversive organization.",
  "Bringing, possessing, or displaying obscene or pornographic materials within the school premises.",
  "Abusive use of school facilities, space, building, apparatus, equipment, books, tools, or materials.",
  "Public Display of Affection (PDA) inside and outside the school premises.",
  "Any other cause analogous to the foregoing as may be appropriated by the school.",
];

const graveOffensesA = [
  "Theft, pilferage of school equipment, extortion, robbery or any attempt thereof and any form of dishonesty.",
  "Gambling in any form within the school premises.",
  "Carrying unauthorized deadly/harmful weapons or explosives within school premises, such as but not limited to guns, knives, icepicks, darts and the like.",
  "Direct assault upon administrators, teachers, employees and students; uttering defamatory or libelous statements; participating in any melee, brawl, fighting, stabbing, or quarreling.",
  "Tampering, forging, alteration, falsification or misuse of school records, documents and/or credentials; publishing false information about the school.",
  "Giving or submitting fake, fabricated or misleading information on any official record or document submitted to the school administration.",
];

const graveOffensesB = [
  `Use, possession, sale or distribution of narcotics or dangerous drugs such as "shabu", marijuana or LSD, except when expressly permitted by law.`,
  "Stealing/theft or damage to school property; mulcting, extortion and making unauthorized collection or solicitation of money from any member of the school community.",
  "Engaging in lewd, indecent, immoral or provocative conduct such as passionate kissing, necking, petting and similar acts while within school premises or during school functions.",
  "Elopement, living-in and pregnancy of unmarried students — punishable by dismissal.",
  "Discourtesy to school officials, faculty members and non-academic employees.",
  "Unauthorized use of the school or school officials' name for any purpose such as to solicit for donations.",
  "Cyber bullying resulting to harassment, intimidation or humiliation through electronic means such as texting, email, instant messaging, chatting, social networking websites or other platforms.",
  "Other serious acts of abuse upon another student not falling under the definition of bullying. (See Child Protection Policy, DepEd Order No. 40, s. 2012)",
  "Any other cause analogous to the foregoing as may be appropriated by Marcelino Fule Memorial College.",
];

const dueProcessSteps = [
  "The student shall be informed in writing of the nature and cause of any accusation against him/her/them;",
  "They shall have the right to answer the charges against them, with the assistance of a counsel, if desired;",
  "They shall be informed of the evidence against them;",
  "They shall have the right to adduce evidence in their own behalf; and",
  "The evidence must be considered by the investigating committee or official designated by the school authorities to hear and decide the case.",
];

const penaltyCategories = [
  {
    num: 1,
    term: "Counseling",
    def: "A notice to the student that continuation and/or repetition of specified behavior or conduct may lead to other disciplinary action.",
  },
  {
    num: 2,
    term: "Reprimand",
    def: "Oral or written warning for violation of specified rules and/or regulations.",
  },
  {
    num: 3,
    term: "Suspension",
    def: "The school is allowed to deny or deprive an erring student of attendance in classes for a period not exceeding twenty percent (20%) of the prescribed class days for the school year. Decisions involving suspension exceeding 20% shall be forwarded to the DepEd Regional Office within ten (10) days from termination of the investigation.",
  },
];

// ── BOOK CONTENT MATRIX ───────────────────────────────────────────
const pages = [
  {
    pageNum: 1,
    tag: "H.5",
    title: "Aids Assistance & Code of Discipline",
    searchText: [
      "aids assistance",
      "code of discipline",
      "in case of imminent danger for life or property",
      "policies on student deportment and discipline",
      "marcelino fule memorial college non-sectarian institution christian catholic",
      "high school student handbook",
      "in-loco-parentis faculty apprehension",
      "causes for disciplinary action",
    ].join(" "),
    content: (
      <>
        <span className="hb-sec-tag">H.5</span>
        <div className="hb-sec-title">AIDS ASSISTANCE</div>
        <div className="hb-callout">
          <p>
            In case of imminent danger for life or property, any student may ask
            for aid assistance from any school personnel.
          </p>
        </div>
        <hr className="hb-divider" />
        <div className="hb-pol-title">
          I. POLICIES ON STUDENT DEPORTMENT AND DISCIPLINE
        </div>
        <div className="hb-sub-title">I.1 Code of Discipline</div>
        <p className="hb-body-p">
          The role of education is two-fold: the building of responsible
          citizenry through knowledge and skills and the nurturing of every
          student's positive ideals, attitudes and aspirations that will zero in
          on the best interest of society.
        </p>
        <p className="hb-body-p">
          MARCELINO FULE MEMORIAL COLLEGE is a Non-sectarian Institution with
          Christian Catholic outlook in its objectives and for this reason, all
          bonafide students of MFMC shall in the exercise of their rights and in
          the performance of their responsibilities and duties conduct
          themselves along the traditions, values and ideals of a truly
          Marcelinian and Christian Filipino.
        </p>
        <p className="hb-body-p">
          Every student recognizes and agrees to comply with all the policies,
          rules and regulations of Marcelino Fule Memorial College in general
          and of the Basic Education Department in particular. MFMC adheres to
          the principle of <em>in-loco-parentis</em>. Faculty members and other
          duly authorized officials shall have the rights and responsibility to
          make apprehension and/or refer any violation of this CODE OF
          DISCIPLINE to the proper authorities for appropriate action.
        </p>
        <p className="hb-body-p">
          Every student is required to secure a copy of the HIGH SCHOOL STUDENT
          HANDBOOK, must be knowledgeable of its contents, and must know,
          understand, and comply with all memoranda, announcements, circulars,
          directives, letters, and similar matters posted by the Office of the
          Principal.
        </p>
        <p className="hb-body-p">
          All students should conduct and present themselves in a decent manner,
          observe courtesy and decorum in dealing with other people at all times
          and in all places.
        </p>
        <hr className="hb-divider" />
        <div className="hb-sub-title">I.2 Causes for Disciplinary Action</div>
        <p className="hb-body-p">
          The following acts or omissions are deemed improper conduct for which
          a student may be subject to disciplinary action:
        </p>
      </>
    ),
  },
  {
    pageNum: 2,
    tag: "I.2",
    title: "Light Offenses",
    searchText: ["light offenses", ...lightOffenses].join(" "),
    content: (
      <>
        <div className="hb-offense-box">
          <div className="hb-offense-label">Light Offenses</div>
          {lightOffenses.map((t, i) => (
            <div className="hb-item" key={i}>
              <span className="hb-num">{i + 1}.</span>
              <span>{t}</span>
            </div>
          ))}
        </div>
        <div className="hb-penalty">
          <div className="hb-penalty-title">Penalties for Light Offenses:</div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">1st Offense</span>
            <span>Oral Reprimand or Counseling</span>
          </div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">2nd Offense</span>
            <span>Censure / Written Warning</span>
          </div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">3rd Offense</span>
            <span>Suspension with Community Service</span>
          </div>
        </div>
      </>
    ),
  },
  {
    pageNum: 3,
    tag: "I.2",
    title: "Major Offenses",
    searchText: [
      "major offenses",
      "cheating plagiarism",
      ...majorOffensesA,
      ...cheatingItems,
      ...majorOffensesB,
    ].join(" "),
    content: (
      <>
        <div className="hb-major-box">
          <div className="hb-major-label">
            Major Offenses (3 days suspension)
          </div>
          {majorOffensesA.map((t, i) => (
            <div className="hb-item" key={i}>
              <span className="hb-num">{i + 1}.</span>
              <span>{t}</span>
            </div>
          ))}
          <div className="hb-item">
            <span className="hb-num">7.</span>
            <span>
              Cheating in any examination, test, quiz, project, report or
              assignment — student gets a failing grade. Cheating includes:
            </span>
          </div>
          {cheatingItems.map((t, i) => (
            <div className="hb-sub-item" key={i}>
              <span className="hb-sub-num">7.{i + 1}</span>
              <span>{t}</span>
            </div>
          ))}
          {majorOffensesB.map((t, i) => (
            <div className="hb-item" key={i}>
              <span className="hb-num">{i + 8}.</span>
              <span>{t}</span>
            </div>
          ))}
        </div>
        <div className="hb-penalty">
          <div className="hb-penalty-title">Penalties for Major Offenses:</div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">1st Offense</span>
            <span>
              Written Warning/Censure to Suspension with replacement/payment
              (when applicable)
            </span>
          </div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">2nd Offense</span>
            <span>Suspension with Community Service (3 days)</span>
          </div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">3rd Offense</span>
            <span>Suspension with Intervention (15 days)</span>
          </div>
        </div>
      </>
    ),
  },
  {
    pageNum: 4,
    tag: "I.2",
    title: "Grave Offenses",
    searchText: [
      "grave offenses",
      "hazing narcotics dangerous drugs",
      ...graveOffensesA,
      ...graveOffensesB,
    ].join(" "),
    content: (
      <>
        <div className="hb-grave-box">
          <div className="hb-grave-label">Grave Offenses</div>
          {graveOffensesA.map((t, i) => (
            <div className="hb-item" key={i}>
              <span className="hb-num">{i + 1}.</span>
              <span>{t}</span>
            </div>
          ))}
          <div className="hb-item">
            <span className="hb-num">7.</span>
            <span>
              Hazing in any form committed in connection with a student
              activity, whether within or outside school premises.
              <span style={{ paddingLeft: 12, display: "block" }}>
                a. Recruiters may be dismissed/dropped from the school roll
                immediately.
              </span>
              <span style={{ paddingLeft: 12, display: "block" }}>
                b. Victims may be allowed to finish the school year and given
                transfer credentials at year end.
              </span>
            </span>
          </div>
          {graveOffensesB.map((t, i) => (
            <div className="hb-item" key={i}>
              <span className="hb-num">{i + 8}.</span>
              <span>{t}</span>
            </div>
          ))}
        </div>
        <div className="hb-penalty">
          <div className="hb-penalty-title">Penalties for Grave Offenses:</div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">1st Offense</span>
            <span>Suspension with Intervention (10 school days)</span>
          </div>
          <div className="hb-penalty-row">
            <span className="hb-penalty-off">2nd Offense</span>
            <span>Exclusion and recommendation for expulsion to the DepEd</span>
          </div>
        </div>
      </>
    ),
  },
  {
    pageNum: 5,
    tag: "I.3",
    title: "Due Process & Procedures",
    searchText: [
      "due process",
      "procedures for light offenses",
      "procedures for major and grave offenses",
      "disciplinary board school president",
      ...dueProcessSteps,
    ].join(" "),
    content: (
      <>
        <div className="hb-sub-title">1.3 Due Process</div>
        <p className="hb-body-p">
          Once a student is found to have committed a school violation, the
          following standards shall be complied with to protect the student's
          right to due process:
        </p>
        {dueProcessSteps.map((t, i) => (
          <div className="hb-item" key={i}>
            <span className="hb-num">{i + 1}.</span>
            <span>{t}</span>
          </div>
        ))}
        <hr className="hb-divider" />
        <div className="hb-sec-title" style={{ marginTop: 8 }}>
          Procedures
        </div>
        <div className="hb-sub-title">For Light Offenses</div>
        <div className="hb-item">
          <span className="hb-num">1.</span>
          <span>
            Subject teacher or the Faculty Chairman shall conduct a preliminary
            investigation. Action should be taken at own level.
          </span>
        </div>
        <div className="hb-item">
          <span className="hb-num">2.</span>
          <span>
            The teacher classifies the concerns into academic, behavioral or
            disciplinary. If academic, refer to the Principal; if behavioral,
            refer to the Guidance Counselor; and if disciplinary, refer to the
            Discipline Officer. The issue must be settled at this level.
          </span>
        </div>
        <div className="hb-sub-title">For Major and Grave Offenses</div>
        <div className="hb-item">
          <span className="hb-num">1.</span>
          <span>Refer to guidelines 1.1 and 1.2 above.</span>
        </div>
        <div className="hb-item">
          <span className="hb-num">2.</span>
          <span>Call the attention of the parents.</span>
        </div>
        <div className="hb-item">
          <span className="hb-num">3.</span>
          <span>
            The Principal shall conduct a separate investigation and thereafter
            make necessary referral to the Disciplinary Board (Members of the
            Administrative Council), chaired by the Head of Security and
            Discipline. The Board submits its findings and recommendations to
            the School President for final decision, which is irrevocable.
          </span>
        </div>
        <p className="hb-body-p" style={{ marginTop: 12 }}>
          Any baseless and/or malicious complaint shall be considered as a grave
          offense and shall be subject to disciplinary action. All complaints
          must be in writing and duly signed by the Subject Teacher or Faculty
          Chairman, Security and Discipline Officer and Guidance Counselor,
          addressed to the School Principal.
        </p>
        <p
          className="hb-body-p"
          style={{ fontWeight: 700, textAlign: "center" }}
        >
          ALL PARTIES CONCERNED SHALL BE ACCORDED DUE PROCESS.
        </p>
      </>
    ),
  },
  {
    pageNum: 6,
    tag: "I.4",
    title: "Administrative Penalties",
    searchText: [
      "categories for administrative penalties",
      "exclusion or dismissal",
      "expulsion",
      "suspension with intervention",
      "suspension with community service",
      ...penaltyCategories.map((p) => `${p.term} ${p.def}`),
    ].join(" "),
    content: (
      <>
        <div className="hb-sub-title">
          1.4 Categories for Administrative Penalties
        </div>
        {penaltyCategories.map(({ num, term, def }) => (
          <div className="hb-item" key={num} style={{ marginBottom: 10 }}>
            <span className="hb-num">{num}.</span>
            <span>
              <strong>{term}.</strong> {def}
            </span>
          </div>
        ))}
        <div className="hb-sub-item" style={{ marginBottom: 6 }}>
          <span className="hb-sub-num">3.1</span>
          <span>With Intervention</span>
        </div>
        <div className="hb-sub-item" style={{ marginBottom: 10 }}>
          <span className="hb-sub-num">3.2</span>
          <span>With Community Service</span>
        </div>
        <div className="hb-item" style={{ marginBottom: 10 }}>
          <span className="hb-num">4.</span>
          <span>
            <strong>Exclusion or Dismissal.</strong> The school is allowed to
            exclude or drop the name of the erring student from the school rolls
            for being undesirable, and transfer credentials shall be immediately
            issued. A summary investigation shall have been conducted, and no
            prior approval of DepEd is required. The decision, together with all
            pertinent papers, shall be filed in the school for a period of one
            (1) year to afford DepEd the opportunity to review the case in the
            event an appeal is taken.
          </span>
        </div>
        <div className="hb-item" style={{ marginBottom: 10 }}>
          <span className="hb-num">5.</span>
          <span>
            <strong>Expulsion.</strong> An extreme penalty consisting of the
            student's exclusion from admission to any public or private school
            in the Philippines, which requires the approval of the Secretary of
            DepEd. The decision, together with the supporting papers, shall be
            forwarded to the DepEd Regional Office concerned within ten (10)
            days from the termination of the investigation of each case.
          </span>
        </div>
      </>
    ),
  },
];

// ── helper: escape a string for safe use inside a RegExp ──
function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ── helper: wrap the plain-string case of a query match in <mark> ──
function highlightText(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const parts = text.split(new RegExp(`(${escapeRegExp(q)})`, "gi"));
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark className="hb-search-highlight" key={i}>
        {part}
      </mark>
    ) : (
      part
    )
  );
}

// ── helper: recursively walk a tree of React nodes, highlighting any
//    plain-text nodes that contain the current search query ──
function highlightContent(node: ReactNode, query: string): ReactNode {
  if (!query.trim()) return node;

  if (typeof node === "string" || typeof node === "number") {
    return highlightText(String(node), query);
  }

  if (Array.isArray(node)) {
    return node.map((child, i) => (
      <Fragment key={i}>{highlightContent(child, query)}</Fragment>
    ));
  }

  if (isValidElement(node)) {
    const children = (node.props as { children?: ReactNode }).children;
    if (children === undefined) return node;
    return cloneElement(
      node as React.ReactElement<{ children?: ReactNode }>,
      undefined,
      highlightContent(children, query)
    );
  }

  return node;
}

// ── PAGE CANVAS RENDERING CARD ──
function PageCard({
  idx,
  onPrev,
  onNext,
  current,
  total,
  query,
}: {
  idx: number;
  onPrev: () => void;
  onNext: () => void;
  current: number;
  total: number;
  query: string;
}) {
  const { pageNum, content } = pages[idx];
  return (
    <>
      <Letterhead />
      <div className="hb-content">{highlightContent(content, query)}</div>
      <div className="hb-footer-area">
        <div className="hb-footer-meta">
          <span className="hb-footer-txt"></span>
          <span className="hb-footer-pg">
            Page {pageNum} of {total}
          </span>
        </div>
        <div className="hb-nav">
          <button
            className="hb-nav-btn"
            onClick={onPrev}
            disabled={current === 0}
          >
            ← Previous
          </button>
          <div className="hb-dots">
            {pages.map((_, i) => (
              <div
                key={i}
                className={`hb-dot${i === current ? " active" : ""}`}
              />
            ))}
          </div>
          <button
            className="hb-nav-btn"
            onClick={onNext}
            disabled={current === total - 1}
          >
            Next →
          </button>
        </div>
      </div>
    </>
  );
}

// ── SEARCH BAR ──
function HandbookSearch({
  query,
  onQueryChange,
  onSelect,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  onSelect: (idx: number) => void;
}) {
  const [stuck, setStuck] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Detects when the sticky search bar has "stuck" to the top so we can
  // add a subtle shadow, using an IntersectionObserver on a 1px sentinel
  // placed just above the search bar in normal flow.
  const sentinelCallback = (node: HTMLDivElement | null) => {
    sentinelRef.current = node;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting),
      { threshold: 0, rootMargin: "-61px 0px 0px 0px" }
    );
    observer.observe(node);
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return pages
      .map((p, idx) => ({ idx, ...p }))
      .filter((p) => p.searchText.toLowerCase().includes(q))
      .slice(0, 6);
  }, [query]);

  const handleSelect = (idx: number) => {
    onSelect(idx);
  };

  return (
    <>
      <div ref={sentinelCallback} style={{ height: 0 }} />
      <div className={`hb-search-wrap${stuck ? " hb-search-stuck" : ""}`}>
        <input
          type="text"
          className="hb-search-input"
          placeholder="Search the handbook… (e.g. cheating, hazing, suspension)"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {query ? (
          <button
            type="button"
            className="hb-search-clear"
            onClick={() => onQueryChange("")}
            aria-label="Clear search"
          >
            ✕
          </button>
        ) : (
          <span className="hb-search-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>
        )}

        {query && (
          <div className="hb-search-results">
            {results.length > 0 ? (
              results.map((r) => (
                <div
                  key={r.idx}
                  className="hb-search-result"
                  onClick={() => handleSelect(r.idx)}
                >
                  <span className="hb-search-result-tag">{r.tag}</span>
                  <span className="hb-search-result-title">{r.title}</span>
                </div>
              ))
            ) : (
              <div className="hb-search-empty">No matching sections found.</div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// ── MAIN EXPORTABLE WRAPPER COMPONENT ──
export default function MFMCHandbook() {
  const total = pages.length;

  // Navigation states
  const [sidebarHovered, setSidebarHovered] = useState(false);

  // Search query — lifted up so it can also drive in-page highlighting
  const [searchQuery, setSearchQuery] = useState("");

  // Book flipping engine states
  const [current, setCurrent] = useState(0);
  const [nextIdx, setNextIdx] = useState<number | null>(null);
  const [dir, setDir] = useState<string>("");
  const [flipping, setFlipping] = useState(false);
  const busy = useRef(false);

  const flipTo = (next: number) => {
    if (busy.current || next === current || next < 0 || next >= total) return;
    busy.current = true;
    const direction = next > current ? "next" : "prev";
    setNextIdx(next);
    setDir(direction);
    setFlipping(true);
    setTimeout(() => {
      setCurrent(next);
      setNextIdx(null);
      setDir("");
      setFlipping(false);
      busy.current = false;
    }, 520);
  };

  const prev = () => flipTo(current - 1);
  const next = () => flipTo(current + 1);

  return (
    <div className="app-container">
      <style>{css}</style>

      {/* ── TOP GREEN HEADER BANNER ── */}
      <header className="top-header-banner" />

      {/* ── LOWER HORIZONTAL CONTENT AREA ── */}
      <div className="lower-layout">
        <ElementarySideMenu
          hovered={sidebarHovered}
          onHoverChange={setSidebarHovered}
        />

        {/* ── HANDBOOK MAIN VIEW AREA ── */}
        <main className="main-content">
          <div className="hb-wrap">
            <HandbookSearch
              query={searchQuery}
              onQueryChange={setSearchQuery}
              onSelect={flipTo}
            />

            <div className="hb-scene">
              {/* UNDER: next page — visible instantly on bottom layer */}
              {nextIdx !== null && (
                <div className="hb-page-under">
                  <div className="hb-page">
                    <PageCard
                      idx={nextIdx}
                      onPrev={prev}
                      onNext={next}
                      current={nextIdx}
                      total={total}
                      query={searchQuery}
                    />
                  </div>
                </div>
              )}

              {/* TOP: current page — handles the turn transition away */}
              <div
                className={`hb-page-top${flipping ? ` flip-out-${dir}` : ""}`}
              >
                <div className="hb-page">
                  <PageCard
                    idx={current}
                    onPrev={prev}
                    onNext={next}
                    current={current}
                    total={total}
                    query={searchQuery}
                  />
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}