(() => {
  "use strict";

  const DATA_FILE_NAME = "diszkertek-napi-adatok.zip";
  const LEGACY_DATA_FILE_NAME = "diszkertek-napi-adatok.json";
  const LOCAL_DATA_KEY = "diszkertek-napi-adatok-v1";
  const RECOVERY_KEY = "diszkertek-napi-helyreallitas-v1";
  const DB_NAME = "diszkertek-napi-mappakapcsolat";
  const DB_STORE = "handles";
  const INSTALLED_KEY = "diszkertek-napi-installed-v1";
  const PENDING_DELETIONS_KEY = "diszkertek-napi-fuggo-torlesek-v1";
  const PENDING_PLANS_KEY = "diszkertek-napi-fuggo-tervek-v1";
  const PENDING_WORK_ITEMS_KEY = "diszkertek-napi-fuggo-elojegyzesek-v1";
  const PENDING_CONFIG_KEY = "diszkertek-napi-fuggo-torzsadat-v1";
  const PENDING_CONFIG_CHANGES_KEY = "diszkertek-napi-fuggo-torzsadat-modositasok-v1";
  const WEEK_ANCHOR_KEY = "diszkertek-napi-heti-pozicio-v1";
  const MONTH_ANCHOR_KEY = "diszkertek-napi-havi-pozicio-v1";
  const UPDATE_RELOAD_DATE_KEY = "diszkertek-napi-frissites-datuma-v1";
  const NOTIFICATION_DEVICE_KEY = "diszkertek-napi-ertesitesi-eszkoz-v1";
  const FINAL_NOTE = "A nap végén mindenki vegye ki a szemetét az autóból és hagyjon rendet maga után!";
  const DEFAULT_MEETING = "telephely, 6:30";
  const DEFAULT_STOPS = "Vizeshűtő, Lidl, Dohánybolt";
  const WORK_ITEM_TYPES = {
    work: { label: "Munka", color: "#2f6944" },
    survey: { label: "Felmérés", color: "#a84a16" },
    meeting: { label: "Megbeszélés", color: "#5b4a91" },
    personal: { label: "Személyes", color: "#287b83" }
  };
  const INTENSITY_DESCRIPTIONS = {
    1: "Lassú tempó – kényelmesebb munkavégzés, több pihenőidővel.",
    2: "Kímélő tempó – folyamatos, de nyugodt munkavégzés, sietség nélkül.",
    3: "Normál tempó – átlagos, megszokott, folyamatos és egyenletes haladás.",
    4: "Fokozott tempó – lendületes munkavégzés, kevés pihenővel és nagyobb koncentrációval.",
    5: "Maximális tempó – nagyon gyors, koncentrált munkavégzés; a mielőbbi befejezés kiemelt."
  };
  const QUALITY_DESCRIPTIONS = {
    1: "Minimális kivitelezési szint – a feladat legyen elvégezve; a részletek nem elsődlegesek.",
    2: "Alap kivitelezési szint – rendezett összkép, apró pontatlanságok elfogadhatók.",
    3: "Normál minőség – a megszokott szakmai színvonalon, rendezetten kell dolgozni.",
    4: "Igényes kivitelezés – fokozott figyelem a részletekre, szélekre és befejezésekre.",
    5: "Prémium kivitelezés – maximális precizitás; minden részlet legyen pontos és kifogástalan."
  };
  const $ = selector => document.querySelector(selector);
  const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const deepCopy = value => JSON.parse(JSON.stringify(value));
  const isoToday = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  function storedCalendarPosition(key, fallback, pattern) {
    try { const value = sessionStorage.getItem(key); return pattern.test(value || "") ? value : fallback; }
    catch (_) { return fallback; }
  }
  const escapeHTML = value => String(value ?? "").replace(/[&<>"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]);
  const searchKey = value => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("hu-HU").trim();
  const readableError = error => {
    if (error?.name === "AbortError") return "A művelet megszakadt.";
    const message = error?.message || "Váratlan hiba történt.";
    if (/jwt issued at future/i.test(message)) return "Az időellenőrzés miatt a kapcsolat késett. Kérlek, nyomd meg újra a Frissítés gombot.";
    return message;
  };

  const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    return value >>> 0;
  });
  function crc32(bytes) {
    let value = 0xffffffff;
    bytes.forEach(byte => { value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8); });
    return (value ^ 0xffffffff) >>> 0;
  }
  function zipView(size) { return new DataView(new ArrayBuffer(size)); }
  function joinBytes(parts) {
    const result = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
    let offset = 0; parts.forEach(part => { const bytes = part instanceof Uint8Array ? part : new Uint8Array(part.buffer); result.set(bytes, offset); offset += bytes.byteLength; });
    return result;
  }
  function createDataZip(payload, jsonFilename = "diszkertek-napi-adatok.json") {
    const encoder = new TextEncoder(); const name = encoder.encode(jsonFilename); const content = encoder.encode(JSON.stringify(payload, null, 2)); const checksum = crc32(content);
    const local = zipView(30); local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint32(14, checksum, true); local.setUint32(18, content.length, true); local.setUint32(22, content.length, true); local.setUint16(26, name.length, true);
    const central = zipView(46); central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true); central.setUint16(8, 0x0800, true); central.setUint32(16, checksum, true); central.setUint32(20, content.length, true); central.setUint32(24, content.length, true); central.setUint16(28, name.length, true);
    const centralOffset = 30 + name.length + content.length; const end = zipView(22); end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true); end.setUint32(12, 46 + name.length, true); end.setUint32(16, centralOffset, true);
    return new Blob([joinBytes([local, name, content, central, name, end])], { type: "application/zip" });
  }
  async function readDataArchive(file) {
    if (!file.name.toLowerCase().endsWith(".zip")) return JSON.parse(await file.text());
    const bytes = new Uint8Array(await file.arrayBuffer()); const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 30 || view.getUint32(0, true) !== 0x04034b50) throw new Error("A ZIP-adatmentés sérült vagy nem megfelelő.");
    if (view.getUint16(8, true) !== 0) throw new Error("Ez a ZIP nem az alkalmazás saját adatmentése.");
    const size = view.getUint32(18, true); const nameLength = view.getUint16(26, true); const extraLength = view.getUint16(28, true); const start = 30 + nameLength + extraLength;
    return JSON.parse(new TextDecoder().decode(bytes.slice(start, start + size)));
  }

  const workerSeeds = [
    ["Márk", "#22577a", false], ["Gábor", "#8a4f14", false], ["Attila", "#7a3e65", false],
    ["Gyula", "#356859", false], ["Bendegúz", "#795548", false], ["Ádám", "#5d4e9b", false], ["Tamás", "#9a342b", true]
  ];
  const workerPalette = ["#22577a", "#8a4f14", "#7a3e65", "#356859", "#795548", "#5d4e9b", "#9a342b", "#2f6944", "#c05a24", "#56636b"];
  const vehiclePalette = ["#c18a00", "#c84b43", "#3c82a8", "#805eaa", "#3f7655", "#b65f21", "#596870", "#9a4266"];
  const toolSeeds = ["hosszúláncos", "sövénynyíró", "kisláncos", "hosszúfűrész", "damilos", "kék villa", "big bag zsák", "fűhenger", "talicska", "gereblye", "lapát", "ásó"];
  const materialSeeds = [
    ["Termőföld", "", "m³"], ["Támfalkő", "", "db"], ["Vasgálic", "", "g"], ["Magellan", "", "kupak"],
    ["Amalgerol", "", "ml"], ["Amistar", "", "ml"], ["Cemix gyorskötő beton", "", "zsák"], ["2–5-ös andezit", "", "m³"]
  ];

  function createInitialData() {
    const workers = workerSeeds.map(([name, color, manager], index) => ({ id: uid(), name, color, manager, active: true, order: index }));
    const vehicles = ["Platós", "Dobozos", "Merci", "Opel"].map((name, index) => ({ id: uid(), name, color: vehiclePalette[index], active: true, order: index }));
    const tools = toolSeeds.map((name, index) => ({ id: uid(), name, active: true, order: index }));
    const materials = materialSeeds.map(([name, source, unit], index) => ({ id: uid(), name, source, unit, active: true, order: index }));
    const toolId = name => tools.find(tool => tool.name === name)?.id;
    const templates = [
      {
        id: uid(), name: "Kertkarbantartás", active: true, toolIds: [], materials: [],
        steps: ["Munkanaplót megírni."], order: 0
      },
      {
        id: uid(), name: "Favágás és zöldhulladék", active: true,
        toolIds: ["hosszúláncos", "kisláncos", "hosszúfűrész", "kék villa", "big bag zsák"].map(toolId).filter(Boolean),
        materials: [], steps: ["Favágás elvégzése.", "A zöldhulladék összegyűjtése.", "Munkanapló megírása."], order: 1
      },
      {
        id: uid(), name: "Füvesítés és támfalépítés", active: true,
        toolIds: ["fűhenger", "talicska", "gereblye", "lapát", "ásó"].map(toolId).filter(Boolean),
        materials: [{ source: "", name: "Termőföld", quantity: "", unit: "m³" }, { source: "", name: "Támfalkő", quantity: "", unit: "db" }],
        steps: ["A terület előkészítése.", "A füvesítés és támfalépítés elvégzése.", "A terület rendbetétele.", "Munkanapló megírása."], order: 2
      },
      {
        id: uid(), name: "Vakondháló terítése", active: true,
        toolIds: ["gereblye", "lapát", "fűhenger"].map(toolId).filter(Boolean), materials: [],
        steps: ["A vakondháló kifeszítése és leszúróval rögzítése.", "A termőföld szintre húzása és hengerezése.", "Munkanapló megírása."], order: 3
      },
      {
        id: uid(), name: "Indulás előtti feladatok", active: true, toolIds: [], materials: [],
        steps: ["Rendrakás.", "Anyagok feltöltése.", "Üzemanyagok és olajok feltöltése.", "Zöldhulladék rendezése.", "Zsákok kiürítése.", "Szerszámok ellenőrzése.", "Szervizelendő gépek elkülönítése."], order: 4
      },
      {
        id: uid(), name: "Aknaépítés", active: true, toolIds: [], materials: [],
        steps: ["Aknaépítés folytatása.", "Munkanapló megírása."], order: 5
      },
      {
        id: uid(), name: "Talajpermetezés – 4 in 1", active: true, toolIds: [],
        materials: [
          { source: "", name: "Vasgálic", quantity: "150", unit: "g / 15 l víz" },
          { source: "", name: "Magellan", quantity: "1", unit: "kupak / 15 l víz" },
          { source: "", name: "Amalgerol", quantity: "150", unit: "ml / 15 l víz" },
          { source: "", name: "Amistar", quantity: "15", unit: "ml / 15 l víz" }
        ],
        steps: ["Ha a gyomirtós permetezővel dolgoztok, előtte a tartályt és a pisztolyt is alaposan ki kell öblíteni.", "A keverék elkészítése a megadott arányban.", "Talajpermetezés elvégzése."], order: 6
      },
      {
        id: uid(), name: "Kertépítés", active: true, toolIds: [], materials: [],
        steps: ["A helyszínen egyeztetett kertépítési feladatok elvégzése.", "Munkanaplót megírni."], order: 7
      },
      {
        id: uid(), name: "Földmunka", active: true, toolIds: ["talicska", "gereblye", "lapát", "ásó"].map(toolId).filter(Boolean), materials: [],
        steps: ["A föld elgereblyézése és szintre húzása.", "A munkaterület rendezése.", "Munkanaplót megírni."], order: 8
      },
      {
        id: uid(), name: "Betonozás", active: true, toolIds: [], materials: [],
        steps: ["Betonozási munkák elvégzése.", "Munkanaplót megírni."], order: 9
      },
      {
        id: uid(), name: "Gumipálya építés", active: true, toolIds: [], materials: [],
        steps: ["A gumipálya építése és igazítása.", "A munkaterület rendezése.", "Munkanaplót megírni."], order: 10
      },
      {
        id: uid(), name: "Villanyszerelés", active: true, toolIds: ["ásó"].map(toolId).filter(Boolean), materials: [],
        steps: ["A T-elágazások ellenőrzése és felszerelése.", "A gégecső megfelelő mélységbe helyezése.", "Munkanaplót megírni."], order: 11
      },
      {
        id: uid(), name: "Szegélyépítés", active: true, toolIds: ["talicska", "lapát", "ásó"].map(toolId).filter(Boolean), materials: [],
        steps: ["A szegély beállítása és építésének folytatása.", "Munkanaplót megírni."], order: 12
      },
      {
        id: uid(), name: "Rendrakás és szállítás", active: true, toolIds: ["kék villa", "big bag zsák"].map(toolId).filter(Boolean), materials: [],
        steps: ["Rendrakás a telephelyen és az autókban.", "A hulladék és a szükséges anyagok elszállítása.", "Munkanaplót megírni."], order: 13
      }
    ];
    templates.forEach(template => { template.steps = (template.steps || []).filter(step => !searchKey(step).includes("munkanaplo")); });
    return { version: 4, updatedAt: new Date().toISOString(), workers, vehicles, tools, materials, templates, customers: [], recurrences: [], plans: [] };
  }

  let data = createInitialData();
  let workingPlan = blankPlan(isoToday());
  let directoryHandle = null;
  let dirty = false;
  let activeSettingsTab = "workers";
  let editingSettingsId = null;
  let pendingCustomerTaskId = null;
  let editingWorkItemId = null;
  let editingWorkItemDate = null;
  let editingReminderTimes = [];
  let assigningWorkItemId = null;
  let weekAnchor = storedCalendarPosition(WEEK_ANCHOR_KEY, isoToday(), /^\d{4}-\d{2}-\d{2}$/);
  let monthAnchor = storedCalendarPosition(MONTH_ANCHOR_KEY, isoToday().slice(0, 7), /^\d{4}-\d{2}$/);
  let installPrompt = null;
  let activePrintPlans = null;
  let previousDocumentTitle = "";
  let allowPageReload = false;
  let activeTaskId = null;
  let collapsedTaskIds = new Set();
  const cachedCustomerDirectory = window.NapiCustomerDirectory?.cached?.() || { directory: [], savedAt: null };
  let customerDirectory = cachedCustomerDirectory.directory;
  let customerDirectoryState = customerDirectory.length ? "cache" : "disconnected";
  let customerDirectoryLastSync = cachedCustomerDirectory.savedAt;
  let customerDirectorySyncing = false;
  let customerDirectoryLastAttempt = 0;
  let cloudSyncTimer = null;
  let printRenderTimer = null;
  let cloudSyncing = false;
  let cloudWritePromise = Promise.resolve();
  let storedConfigChanges = [];
  try { storedConfigChanges = JSON.parse(localStorage.getItem(PENDING_CONFIG_CHANGES_KEY)) || []; } catch (_) { /* Üres listával folytatjuk. */ }
  let pendingConfigChanges = Array.isArray(storedConfigChanges) ? storedConfigChanges : [];
  let cloudConfigDirty = pendingConfigChanges.length > 0 || localStorage.getItem(PENDING_CONFIG_KEY) === "true";
  let configRevisions = {};
  let lastCloudConfigUpdatedAt = "";
  let storedPendingPlans = [];
  try { storedPendingPlans = JSON.parse(localStorage.getItem(PENDING_PLANS_KEY)) || []; } catch (_) { /* Üres listával folytatjuk. */ }
  const pendingCloudPlanDates = new Set(Array.isArray(storedPendingPlans) ? storedPendingPlans : []);
  let storedPendingWorkItems = [];
  try { storedPendingWorkItems = JSON.parse(localStorage.getItem(PENDING_WORK_ITEMS_KEY)) || []; } catch (_) { /* Üres listával folytatjuk. */ }
  const pendingCloudWorkItemDates = new Set(Array.isArray(storedPendingWorkItems) ? storedPendingWorkItems : []);
  let storedPendingDeletions = [];
  try { storedPendingDeletions = JSON.parse(localStorage.getItem(PENDING_DELETIONS_KEY)) || []; } catch (_) { /* Üres listával folytatjuk. */ }
  const pendingCloudDeletedDates = new Set(Array.isArray(storedPendingDeletions) ? storedPendingDeletions : []);

  function blankTask() {
    const id = uid();
    return { id, teamId: id, entryType: "customer", customerId: null, locationId: null, customerName: "", address: "", startTime: "", workerIds: [], vehicleIds: [], jobs: [], toolIds: [], toolQuantities: {}, extraTools: "", materials: [], workLogRequired: true, workIntensity: 3, workQuality: 3, notes: "" };
  }
  function blankPlan(date) { return { id: uid(), date, meeting: DEFAULT_MEETING, stops: DEFAULT_STOPS, generalNote: "", workItems: [], deletedWorkItemIds: [], tasks: [] }; }
  function normalizeData(candidate) {
    if (!candidate || typeof candidate !== "object") throw new Error("Az adatfájl nem megfelelő formátumú.");
    const initial = createInitialData();
    const templates = Array.isArray(candidate.templates) ? candidate.templates.map(template => {
      let steps = Array.isArray(template.steps) ? template.steps.filter(step => !searchKey(step).includes("munkanaplo")) : [];
      if (searchKey(template.name) === "kertkarbantartas") steps = steps.filter(step => searchKey(step) !== "kertkarbantartas elvegzese.");
      const templateMaterials = Array.isArray(template.materials) ? template.materials.map(normalizeMaterialItem) : [];
      return { ...template, note: String(template.note || ""), materials: templateMaterials, steps };
    }) : initial.templates;
    initial.templates.forEach(seed => {
      if (!templates.some(template => searchKey(template.name) === searchKey(seed.name))) templates.push(deepCopy(seed));
    });
    const normalizeTask = task => {
      const existingJobs = Array.isArray(task.jobs) ? task.jobs : [];
      const legacyTemplate = task.templateId ? templates.find(template => template.id === task.templateId) : null;
      const jobs = existingJobs.length ? existingJobs.map((job, index) => ({
        id: job.id || `${task.id || "task"}-job-${index}`,
        templateId: job.templateId || null,
        name: String(job.name || "").trim(),
        note: String(job.note || ""),
        steps: Array.isArray(job.steps) ? job.steps.filter(step => !searchKey(step).includes("munkanaplo")) : []
      })) : (task.templateId || task.title || task.steps?.length ? [{
        id: `${task.id || "task"}-legacy-job`,
        templateId: task.templateId || null,
        name: String(task.title || legacyTemplate?.name || "Feladat").trim(),
        note: String(legacyTemplate?.note || ""),
        steps: (Array.isArray(task.steps) ? task.steps : deepCopy(legacyTemplate?.steps || [])).filter(step => !searchKey(step).includes("munkanaplo"))
      }] : []);
      const { templateId: _legacyTemplateId, title: _legacyTitle, steps: _legacySteps, ...currentTask } = task;
      const toolIds = Array.isArray(task.toolIds) ? task.toolIds : [];
      const toolQuantities = task.toolQuantities && typeof task.toolQuantities === "object" ? { ...task.toolQuantities } : {};
      toolIds.forEach(id => { if (!toolQuantities[id]) toolQuantities[id] = "1"; });
      return { ...currentTask, teamId: task.teamId || task.id || uid(), entryType: task.entryType === "todo" ? "todo" : "customer", customerName: String(task.customerName || ""), address: String(task.address || ""), locationId: task.locationId || null, startTime: String(task.startTime || ""), workerIds: Array.isArray(task.workerIds) ? task.workerIds : [], vehicleIds: Array.isArray(task.vehicleIds) ? task.vehicleIds : [], jobs, toolIds, toolQuantities, extraTools: String(task.extraTools || ""), materials: Array.isArray(task.materials) ? task.materials.map(normalizeMaterialItem) : [], workLogRequired: task.workLogRequired !== false, workIntensity: validRating(task.workIntensity), workQuality: validRating(task.workQuality), notes: String(task.notes || "") };
    };
    return {
      version: 4,
      updatedAt: candidate.updatedAt || new Date().toISOString(),
      workers: Array.isArray(candidate.workers) ? candidate.workers : initial.workers,
      vehicles: Array.isArray(candidate.vehicles) ? candidate.vehicles.map((vehicle, index) => ({ ...vehicle, color: validVehicleColor(vehicle.color, index) })) : initial.vehicles,
      tools: Array.isArray(candidate.tools) ? candidate.tools : initial.tools,
      materials: Array.isArray(candidate.materials) ? candidate.materials.map((item, index) => typeof item === "string" ? { id: uid(), name: item, source: "", unit: "", active: true, order: index } : { ...item, source: String(item.source || ""), unit: String(item.unit || "") }) : initial.materials,
      templates,
      customers: Array.isArray(candidate.customers) ? candidate.customers : [],
      recurrences: Array.isArray(candidate.recurrences) ? candidate.recurrences : [],
      plans: Array.isArray(candidate.plans) ? candidate.plans.map(plan => ({
        ...plan,
        meeting: typeof plan.meeting === "string" ? plan.meeting : DEFAULT_MEETING,
        stops: typeof plan.stops === "string" ? plan.stops : DEFAULT_STOPS,
        generalNote: String(plan.generalNote || ""),
        workItems: Array.isArray(plan.workItems) ? plan.workItems.map(item => ({
          id: item.id || uid(),
          type: ["work", "survey", "meeting", "personal"].includes(item.type) ? item.type : "work",
          customerId: item.customerId || null,
          locationId: item.locationId || null,
          customerName: String(item.customerName || ""),
          address: String(item.address || ""),
          note: String(item.note || ""),
          appointmentTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(item.appointmentTime || "") ? item.appointmentTime : "",
          reminderTimes: [...new Set(Array.isArray(item.reminderTimes) ? item.reminderTimes.filter(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) : [])].sort()
        })) : [],
        deletedWorkItemIds: Array.isArray(plan.deletedWorkItemIds) ? [...new Set(plan.deletedWorkItemIds.filter(Boolean))] : [],
        tasks: Array.isArray(plan.tasks) ? plan.tasks.map(normalizeTask) : []
      })) : []
    };
  }
  function normalizeMaterialItem(item = {}) {
    return { materialId: item.materialId || null, source: String(item.source || item.purchaseLocation || item.address || ""), name: String(item.name || ""), quantity: String(item.quantity || ""), unit: String(item.unit || "") };
  }
  function validRating(value) { const number = Number(value); return number >= 1 && number <= 5 ? number : 3; }
  function dateFromISO(value) { return new Date(`${value}T12:00:00`); }
  function formatDate(value, options = { year: "numeric", month: "long", day: "numeric", weekday: "long" }) {
    return new Intl.DateTimeFormat("hu-HU", options).format(dateFromISO(value));
  }
  function dateOffset(value, days) {
    const date = dateFromISO(value); date.setDate(date.getDate() + days);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function startOfWeek(value) {
    const date = dateFromISO(value); const daysSinceFriday = (date.getDay() - 5 + 7) % 7; date.setDate(date.getDate() - daysSinceFriday);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function monthOffset(value, offset) {
    const [year, month] = value.split("-").map(Number);
    const date = new Date(year, month - 1 + offset, 1, 12);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }
  function easterSunday(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  function hungarianHoliday(dateValue) {
    const year = Number(dateValue.slice(0, 4)); const easter = easterSunday(year);
    const holidays = new Map([
      [`${year}-01-01`, "Újév"], [`${year}-03-15`, "Nemzeti ünnep"], [dateOffset(easter, -2), "Nagypéntek"],
      [dateOffset(easter, 1), "Húsvéthétfő"], [`${year}-05-01`, "A munka ünnepe"], [dateOffset(easter, 50), "Pünkösdhétfő"],
      [`${year}-08-20`, "Államalapítás ünnepe"], [`${year}-10-23`, "Nemzeti ünnep"], [`${year}-11-01`, "Mindenszentek"],
      [`${year}-12-25`, "Karácsony"], [`${year}-12-26`, "Karácsony másnapja"]
    ]);
    return holidays.get(dateValue) || "";
  }
  function activeSorted(collection) { return collection.filter(item => item.active !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "hu")); }
  function byId(collection, id) { return collection.find(item => item.id === id); }
  function timestampValue(value) { const parsed = Date.parse(value || ""); return Number.isFinite(parsed) ? parsed : 0; }
  function sharedConfigPayload() {
    return { version: data.version, workers: data.workers, vehicles: data.vehicles, tools: data.tools, materials: data.materials, templates: data.templates, customers: data.customers, recurrences: data.recurrences };
  }
  function configRevision(collection, id) { return configRevisions?.[collection]?.[id] || null; }
  function withConfigBaseRevisions(changes) {
    return (changes || []).map(change => ({ ...change, base_revision: change.base_revision ?? configRevision(change.collection, change.id) }));
  }
  function persistPendingConfigChanges() {
    if (pendingConfigChanges.length) {
      localStorage.setItem(PENDING_CONFIG_CHANGES_KEY, JSON.stringify(pendingConfigChanges));
      localStorage.setItem(PENDING_CONFIG_KEY, "true");
    } else {
      localStorage.removeItem(PENDING_CONFIG_CHANGES_KEY);
      localStorage.removeItem(PENDING_CONFIG_KEY);
    }
    cloudConfigDirty = pendingConfigChanges.length > 0;
  }
  function enqueueConfigChanges(changes) {
    pendingConfigChanges = window.NapiDomain.mergeConfigChangeQueue(pendingConfigChanges, withConfigBaseRevisions(changes));
    persistPendingConfigChanges();
  }
  function remapIds(ids, oldItems, newItems) {
    return (ids || []).map(id => {
      if (newItems.some(item => item.id === id)) return id;
      const oldName = oldItems.find(item => item.id === id)?.name;
      return newItems.find(item => searchKey(item.name) === searchKey(oldName))?.id;
    }).filter(Boolean);
  }
  function remapPlanReferences(plan, previous) {
    (plan.tasks || []).forEach(task => {
      task.workerIds = remapIds(task.workerIds, previous.workers, data.workers);
      task.vehicleIds = remapIds(task.vehicleIds, previous.vehicles, data.vehicles);
      const oldToolQuantities = { ...(task.toolQuantities || {}) }; const oldToolIds = [...(task.toolIds || [])];
      task.toolIds = remapIds(oldToolIds, previous.tools, data.tools); task.toolQuantities = {};
      oldToolIds.forEach(oldId => {
        const oldName = previous.tools.find(item => item.id === oldId)?.name; const newId = data.tools.find(item => searchKey(item.name) === searchKey(oldName))?.id;
        if (newId) task.toolQuantities[newId] = oldToolQuantities[oldId] || "1";
      });
      (task.jobs || []).forEach(job => {
        if (!job.templateId || data.templates.some(item => item.id === job.templateId)) return;
        const oldName = previous.templates.find(item => item.id === job.templateId)?.name || job.name;
        job.templateId = data.templates.find(item => searchKey(item.name) === searchKey(oldName))?.id || null;
      });
    });
  }
  function applySharedConfig(payload) {
    if (!payload || typeof payload !== "object") return;
    const previous = { workers: data.workers, vehicles: data.vehicles, tools: data.tools, templates: data.templates };
    const normalized = normalizeData({ ...data, ...payload, plans: data.plans });
    data.workers = normalized.workers; data.vehicles = normalized.vehicles; data.tools = normalized.tools; data.materials = normalized.materials;
    data.templates = normalized.templates; data.customers = normalized.customers; data.recurrences = normalized.recurrences;
    data.plans.forEach(plan => remapPlanReferences(plan, previous)); remapPlanReferences(workingPlan, previous);
  }
  function normalizedRemotePlan(payload) {
    const plan = normalizeData({ ...data, plans: [payload] }).plans[0];
    const deletedWorkItemIds = new Set(plan?.deletedWorkItemIds || []);
    if (plan && deletedWorkItemIds.size) plan.workItems = (plan.workItems || []).filter(item => !deletedWorkItemIds.has(item.id));
    return plan;
  }
  async function pullSharedData({ initial = false, throwOnError = false } = {}) {
    if (cloudSyncing || !navigator.onLine || !window.NapiCloudSync || !window.NapiCustomerDirectory?.hasSession?.()) return false;
    cloudSyncing = true;
    try {
      const remote = await window.NapiCloudSync.pull();
      let dataChanged = false;
      if (remote.config) {
        configRevisions = remote.config.payload?._configRevisions || {};
        if (cloudConfigDirty && !pendingConfigChanges.length) {
          enqueueConfigChanges(window.NapiDomain.configChangesBetween(remote.config.payload, sharedConfigPayload(), { deleteMissing: true }));
        }
        if (!cloudConfigDirty && remote.config.updated_at !== lastCloudConfigUpdatedAt) {
          applySharedConfig(remote.config.payload);
          lastCloudConfigUpdatedAt = remote.config.updated_at || "";
          dataChanged = true;
        }
      }
      else if (initial) enqueueConfigChanges(window.NapiDomain.configChangesBetween({}, sharedConfigPayload()));
      const remoteDates = new Set(); let currentChanged = false; let currentDeleted = false;
      remote.plans.forEach(row => {
        if (row.payload?.deleted) {
          remoteDates.add(row.plan_date);
          const index = data.plans.findIndex(item => item.date === row.plan_date);
          const local = data.plans[index];
          if (pendingCloudPlanDates.has(row.plan_date)) {
            const resolution = window.NapiDomain.resolvePlanConflict(row, local, planHasContent(local));
            if (resolution.action === "retry-from-remote-version") {
              data.plans[index] = resolution.plan;
              if (row.plan_date === workingPlan.date) workingPlan = deepCopy(resolution.plan);
              dataChanged = true;
              return;
            }
            // Ugyanannak a törölt tervnek egy régi példánya vagy egy üres
            // helyi terv nem írhatja felül a szerver törlési jelölését.
            pendingCloudPlanDates.delete(row.plan_date);
            pendingCloudWorkItemDates.delete(row.plan_date);
          }
          if (index >= 0) { data.plans.splice(index, 1); dataChanged = true; }
          pendingCloudPlanDates.delete(row.plan_date);
          pendingCloudWorkItemDates.delete(row.plan_date);
          pendingCloudDeletedDates.delete(row.plan_date);
          if (row.plan_date === workingPlan.date && planHasContent(workingPlan)) {
            localStorage.removeItem(RECOVERY_KEY);
            dirty = false;
            currentChanged = true;
            currentDeleted = true;
          }
          return;
        }
        // A mar elkuldott vagy kuldesre varo helyi torlest egy korabban
        // elindult lekeres ne tudja a regi tervvel visszairni.
        if (pendingCloudDeletedDates.has(row.plan_date)) return;
        const plan = normalizedRemotePlan(row.payload); if (!plan?.date) return;
        remoteDates.add(plan.date); plan.updatedAt = row.updated_at || plan.updatedAt; plan.cloudUpdatedAt = row.updated_at || "";
        const index = data.plans.findIndex(item => item.date === plan.date); const local = data.plans[index];
        const deletedWorkItemIds = new Set([...(local?.deletedWorkItemIds || []), ...(plan.deletedWorkItemIds || [])]);
        plan.deletedWorkItemIds = [...deletedWorkItemIds];
        plan.workItems = (plan.workItems || []).filter(item => !deletedWorkItemIds.has(item.id));
        if (deletedWorkItemIds.size && local && !window.NapiDomain.samePlanContent(local, {
          ...local, deletedWorkItemIds: [...deletedWorkItemIds], workItems: (local.workItems || []).filter(item => !deletedWorkItemIds.has(item.id))
        })) {
          local.deletedWorkItemIds = [...deletedWorkItemIds];
          local.workItems = (local.workItems || []).filter(item => !deletedWorkItemIds.has(item.id));
          if (local.date === workingPlan.date) {
            workingPlan.deletedWorkItemIds = [...deletedWorkItemIds];
            workingPlan.workItems = (workingPlan.workItems || []).filter(item => !deletedWorkItemIds.has(item.id));
          }
          dataChanged = true;
        }
        // A másik eszköz adata addig nem írhatja felül a helyi módosítást vagy
        // törlést, amíg annak közös mentése folyamatban van. Az időbélyegek
        // eszközönként eltérhetnek, ezért itt nem szabad az órákra hagyatkozni.
        if (pendingCloudPlanDates.has(row.plan_date)) {
          if (!pendingCloudWorkItemDates.has(row.plan_date) || !local) return;
          const merged = window.NapiDomain.mergePendingWorkItems(plan, local);
          merged.cloudUpdatedAt = row.updated_at || "";
          if (index >= 0) data.plans[index] = merged;
          if (merged.date === workingPlan.date) workingPlan = deepCopy(merged);
          dataChanged = true;
          return;
        }
        // A szerver az egyetlen közös forrás. Ha ezen az eszközön nincs
        // feltöltésre váró módosítás, mindig a szerver válasza az aktuális;
        // így az eltérően járó telefon- és PC-órák nem akadályozzák a szinkront.
        if (!local || !pendingCloudPlanDates.has(row.plan_date)) {
          const contentChanged = !window.NapiDomain.samePlanContent(local, plan);
          if (index >= 0) data.plans[index] = plan; else data.plans.push(plan);
          dataChanged ||= contentChanged;
          if (plan.date === workingPlan.date && !dirty) {
            currentChanged = !window.NapiDomain.samePlanContent(workingPlan, plan);
            if (!currentChanged) { workingPlan.updatedAt = plan.updatedAt; workingPlan.cloudUpdatedAt = plan.cloudUpdatedAt; }
          }
        }
      });
      persistPendingPlanDates();
      persistPendingDeletionDates();
      if (initial) {
        const missingPlans = data.plans.filter(plan => !remoteDates.has(plan.date));
        for (const plan of missingPlans) await window.NapiCloudSync.pushPlan(plan);
      }
      data.plans.sort((a, b) => b.date.localeCompare(a.date)); localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
      refreshActionPlanOptions();
      const taskEditorActive = Boolean(document.activeElement?.closest?.("#taskList .task-card"));
      if (currentDeleted || (currentChanged && !taskEditorActive)) loadPlan(workingPlan.date, { preserveCalendarPosition: true, preserveEditorState: !currentDeleted });
      else if (dataChanged) { if (!dirty && !taskEditorActive) { renderTasks(); renderWorkItems(); } renderWeek(); renderMonth(); }
      return true;
    } catch (error) {
      console.warn("A háttérszinkron most nem érhető el.", error);
      updateCustomerDirectoryButtons();
      if (throwOnError) throw error;
      return false;
    }
    finally { cloudSyncing = false; }
  }
  async function pushCurrentState({ throwOnError = false } = {}) {
    if (!navigator.onLine || !window.NapiCloudSync || !window.NapiCustomerDirectory?.hasSession?.()) return false;
    let rejectedAsStale = false;
    try {
      const write = async () => {
        const hasPlanContent = planHasContent(workingPlan);
        if (hasPlanContent && dirty && !pendingCloudDeletedDates.has(workingPlan.date)) { upsertWorkingPlan(); pendingCloudPlanDates.add(workingPlan.date); }
        data.updatedAt = new Date().toISOString(); localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
        if (pendingCloudDeletedDates.size) {
          const deletedDates = [...pendingCloudDeletedDates];
          const deletedRows = await window.NapiCloudSync.deletePlans(deletedDates, data.plans);
          (deletedRows || []).forEach(row => {
            if (pendingCloudPlanDates.has(row.plan_date)) return;
            data.plans = data.plans.filter(plan => plan.date !== row.plan_date);
            if (row.payload && !row.payload.deleted) data.plans.push({ ...normalizedRemotePlan(row.payload), cloudUpdatedAt: row.updated_at });
            if (workingPlan.date === row.plan_date && !dirty) loadPlan(row.plan_date, { preserveCalendarPosition: true });
          });
          localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
          deletedDates.forEach(date => pendingCloudDeletedDates.delete(date));
          persistPendingDeletionDates();
        }
        for (const date of [...pendingCloudPlanDates]) {
          if (pendingCloudDeletedDates.has(date)) { pendingCloudPlanDates.delete(date); pendingCloudWorkItemDates.delete(date); continue; }
          const plan = data.plans.find(item => item.date === date);
          if (!plan) { pendingCloudPlanDates.delete(date); pendingCloudWorkItemDates.delete(date); continue; }
          const workItemsOnly = pendingCloudWorkItemDates.has(date);
          let result = await window.NapiCloudSync.pushPlan(plan, { workItemsOnly });
          if (result?.accepted === false) {
            const resolution = window.NapiDomain.resolvePlanConflict(result, plan, planHasContent(plan));
            if (resolution.action === "retry-from-remote-version") {
              const retryPlan = resolution.plan;
              const retryIndex = data.plans.findIndex(item => item.date === date);
              if (retryIndex >= 0) data.plans[retryIndex] = retryPlan;
              if (workingPlan.date === date) workingPlan = deepCopy(retryPlan);
              result = await window.NapiCloudSync.pushPlan(retryPlan, { workItemsOnly });
            }
            if (result?.accepted === false) {
              rejectedAsStale = true;
              const remotePayload = result?.payload;
              if (remotePayload?.deleted) {
                data.plans = data.plans.filter(item => item.date !== date);
                if (workingPlan.date === date) workingPlan = blankPlan(date);
              } else if (remotePayload) {
                const remotePlan = normalizedRemotePlan(remotePayload);
                remotePlan.cloudUpdatedAt = result.updated_at || "";
                const remoteIndex = data.plans.findIndex(item => item.date === date);
                if (remoteIndex >= 0) data.plans[remoteIndex] = remotePlan; else data.plans.push(remotePlan);
                if (workingPlan.date === date) workingPlan = deepCopy(remotePlan);
              }
              pendingCloudPlanDates.delete(date);
              pendingCloudWorkItemDates.delete(date);
              continue;
            }
          }
          if (result?.payload && result?.updated_at) {
            const saved = normalizedRemotePlan(result.payload);
            saved.cloudUpdatedAt = result.updated_at;
            const savedIndex = data.plans.findIndex(item => item.date === date);
            if (savedIndex >= 0) data.plans[savedIndex] = saved;
            if (workingPlan.date === date) workingPlan = deepCopy(saved);
          }
          pendingCloudPlanDates.delete(date);
          pendingCloudWorkItemDates.delete(date);
        }
        persistPendingPlanDates();
        persistPendingWorkItemDates();
        if (cloudConfigDirty && pendingConfigChanges.length) {
          const sentChanges = deepCopy(pendingConfigChanges);
          const result = await window.NapiCloudSync.pushConfig(sentChanges);
          if (result?.payload) {
            configRevisions = result.payload._configRevisions || {};
            pendingConfigChanges = window.NapiDomain.reconcileConfigChangeQueue(pendingConfigChanges, sentChanges, result.conflicts, configRevisions);
            persistPendingConfigChanges();
            lastCloudConfigUpdatedAt = result.updated_at || lastCloudConfigUpdatedAt;
            applySharedConfig(window.NapiDomain.applyConfigChanges(result.payload, pendingConfigChanges));
          }
          if (result?.conflicts?.length) toast("Egy törzsadatot közben egy másik eszköz is módosított; a frissebb közös változat maradt meg.", true);
        }
      };
      const queuedWrite = cloudWritePromise.catch(() => {}).then(write);
      cloudWritePromise = queuedWrite;
      await queuedWrite;
      if (rejectedAsStale) {
        await pullSharedData();
        localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
        persistPendingPlanDates();
        persistPendingWorkItemDates();
        toast("A tervet közben egy másik eszköz frissítette. A frissebb közös változatot töltöttem be.", true);
        return false;
      }
      return true;
    } catch (error) {
      console.warn("A háttérszinkron most nem érhető el.", error);
      updateCustomerDirectoryButtons();
      if (throwOnError) throw error;
      return false;
    }
  }
  function queueCloudSync(delay = 1200) {
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(async () => {
      await waitForCurrentCloudSync();
      await pullSharedData();
      await pushCurrentState();
    }, delay);
  }
  function persistPendingPlanDates() {
    if (pendingCloudPlanDates.size) localStorage.setItem(PENDING_PLANS_KEY, JSON.stringify([...pendingCloudPlanDates]));
    else localStorage.removeItem(PENDING_PLANS_KEY);
  }
  function persistPendingWorkItemDates() {
    if (pendingCloudWorkItemDates.size) localStorage.setItem(PENDING_WORK_ITEMS_KEY, JSON.stringify([...pendingCloudWorkItemDates]));
    else localStorage.removeItem(PENDING_WORK_ITEMS_KEY);
  }
  function persistPendingDeletionDates() {
    if (pendingCloudDeletedDates.size) localStorage.setItem(PENDING_DELETIONS_KEY, JSON.stringify([...pendingCloudDeletedDates]));
    else localStorage.removeItem(PENDING_DELETIONS_KEY);
  }
  function syncDeletedDates(dates) {
    dates.forEach(date => { pendingCloudDeletedDates.add(date); pendingCloudPlanDates.delete(date); pendingCloudWorkItemDates.delete(date); });
    persistPendingPlanDates();
    persistPendingWorkItemDates();
    persistPendingDeletionDates();
    clearTimeout(cloudSyncTimer);
    return pushCurrentState();
  }

  function markDirty(message = "Mentetlen módosítás", { workItemsOnly = false } = {}) {
    dirty = true;
    workingPlan.updatedAt = new Date(Math.max(Date.now(), timestampValue(workingPlan.updatedAt) + 1)).toISOString();
    const hasPlanContent = planHasContent(workingPlan);
    if (hasPlanContent) {
      upsertWorkingPlan();
      pendingCloudDeletedDates.delete(workingPlan.date);
      pendingCloudPlanDates.add(workingPlan.date);
      if (workItemsOnly) pendingCloudWorkItemDates.add(workingPlan.date); else pendingCloudWorkItemDates.delete(workingPlan.date);
      persistPendingPlanDates();
      persistPendingWorkItemDates();
      persistPendingDeletionDates();
    }
    else data.plans = data.plans.filter(plan => plan.date !== workingPlan.date);
    data.updatedAt = workingPlan.updatedAt;
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
    refreshActionPlanOptions();
    $("#saveState").textContent = message;
    try { localStorage.setItem(RECOVERY_KEY, JSON.stringify({ savedAt: new Date().toISOString(), data, workingPlan })); } catch (_) { /* A mappamentés ettől még használható. */ }
    clearTimeout(printRenderTimer);
    printRenderTimer = setTimeout(renderPrintView, 180);
    queueCloudSync();
  }
  function markConfigDirty(changes, message = "Beállítás módosítva • szinkronizálás folyamatban") {
    const effect = window.NapiDomain.configChangeEffects(data, new Date().toISOString());
    data = effect.data;
    enqueueConfigChanges(changes);
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
    $("#saveState").textContent = message;
    clearTimeout(printRenderTimer);
    printRenderTimer = setTimeout(renderPrintView, 180);
    queueCloudSync();
  }
  function markSaved() {
    dirty = false;
    $("#saveState").textContent = `Elmentve • ${new Date().toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" })}`;
    try { localStorage.removeItem(RECOVERY_KEY); } catch (_) { /* Nincs teendő. */ }
  }
  function saveDataLocally() {
    if (dirty) {
      upsertWorkingPlan();
      pendingCloudPlanDates.add(workingPlan.date);
      pendingCloudWorkItemDates.delete(workingPlan.date);
      persistPendingPlanDates();
      persistPendingWorkItemDates();
    }
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
  }
  function setDockOpen(open) {
    const dock = document.querySelector(".action-dock"); const button = $("#dockToggleButton");
    dock.classList.toggle("is-open", open); document.body.classList.toggle("actions-open", open);
    button.setAttribute("aria-expanded", String(open)); button.textContent = open ? "Bezárás ×" : "Műveletek";
  }
  $("#dockToggleButton").addEventListener("click", () => setDockOpen(!document.querySelector(".action-dock").classList.contains("is-open")));
  document.querySelector(".dock-buttons").addEventListener("click", event => { if (event.target.closest("button") && window.matchMedia("(max-width: 760px)").matches) setDockOpen(false); });
  window.matchMedia("(min-width: 761px)").addEventListener?.("change", event => { if (event.matches) setDockOpen(false); });
  function toast(message, error = false) {
    const element = document.createElement("div");
    element.className = `app-toast${error ? " error" : ""}`;
    element.textContent = message;
    $("#toastRegion").append(element);
    setTimeout(() => element.remove(), 4200);
  }

  function openHandleDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function storeDirectoryHandle(handle) {
    const database = await openHandleDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(DB_STORE, "readwrite");
      transaction.objectStore(DB_STORE).put(handle, "directory");
      transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }
  async function readStoredDirectoryHandle() {
    const database = await openHandleDatabase();
    const handle = await new Promise((resolve, reject) => {
      const request = database.transaction(DB_STORE).objectStore(DB_STORE).get("directory");
      request.onsuccess = () => resolve(request.result || null); request.onerror = () => reject(request.error);
    });
    database.close(); return handle;
  }
  async function hasWritePermission(handle, request = false) {
    const options = { mode: "readwrite" };
    if ((await handle.queryPermission(options)) === "granted") return true;
    return request && (await handle.requestPermission(options)) === "granted";
  }
  async function readDataFile(handle) {
    try {
      const file = await (await handle.getFileHandle(DATA_FILE_NAME)).getFile();
      if (file.size) return normalizeData(await readDataArchive(file));
    } catch (error) { if (error?.name !== "NotFoundError") throw error; }
    try {
      const legacy = await (await handle.getFileHandle(LEGACY_DATA_FILE_NAME)).getFile();
      return legacy.size ? normalizeData(JSON.parse(await legacy.text())) : null;
    } catch (error) { if (error?.name !== "NotFoundError") throw error; }
    return null;
  }
  async function writeDataFile() {
    if (!directoryHandle || !(await hasWritePermission(directoryHandle, true))) {
      if (!("showDirectoryPicker" in window)) $("#fileFallbackDialog").showModal();
      else toast("Előbb válaszd ki a mentési mappát.", true);
      return false;
    }
    saveDataLocally();
    $("#saveState").textContent = "Mentés…";
    const fileHandle = await directoryHandle.getFileHandle(DATA_FILE_NAME, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(createDataZip(data));
    await writable.close();
    markSaved();
    return true;
  }
  async function saveCurrentPlan() {
    if (captureTaskEditorState()) markDirty("A beírt mezők rögzítve • mentés folyamatban");
    saveDataLocally();
    markSaved();
    await waitForCurrentCloudSync();
    await pullSharedData();
    const cloudSaved = await pushCurrentState();
    collapsedTaskIds = new Set(workingPlan.tasks.map(task => task.id)); activeTaskId = null; renderTasks(); renderWeek(); renderMonth();
    toast(cloudSaved ? "A napi terv elmentve és minden eszközzel szinkronizálva." : "A napi terv elmentve ezen az eszközön. A közös szinkron internetkapcsolatkor automatikusan folytatódik.");
    return true;
  }
  async function chooseFolder() {
    if (!("showDirectoryPicker" in window)) { $("#fileFallbackDialog").showModal(); return; }
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite", id: "diszkertek-napi-adatok" });
      if (!(await hasWritePermission(handle, true))) throw new Error("A mappa írásához engedély szükséges.");
      const loaded = await readDataFile(handle);
      if (loaded && dirty && !confirm("A kiválasztott mappa adatfájlja felülírja a mostani, mentetlen tervet. Folytatod?")) return;
      directoryHandle = handle;
      await storeDirectoryHandle(handle);
      if (loaded) data = loaded;
      else await writeDataFile();
      updateStorageStatus();
      loadPlan($("#planDate").value || isoToday());
      toast(loaded ? "Az adatfájl betöltődött." : "A mentési mappa elkészült.");
    } catch (error) {
      if (error?.name !== "AbortError") toast(readableError(error), true);
    }
  }
  function updateStorageStatus() {
    if (directoryHandle) {
      $("#folderButton").textContent = "📁 Biztonsági mappa cseréje";
      $("#folderButton").title = `Mentési mappa: ${directoryHandle.name}`;
    } else {
      $("#folderButton").textContent = "📁 Biztonsági adatmappa";
      $("#folderButton").title = "Külön biztonsági másolat mappájának kiválasztása";
    }
  }
  async function waitForCurrentCloudSync() {
    for (let attempt = 0; cloudSyncing && attempt < 40; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  async function refreshApplication() {
    const button = $("#refreshButton");
    button.disabled = true; button.textContent = "⟳ Frissítés…";
    try {
      if (!navigator.onLine) throw new Error("Nincs internetkapcsolat. Kapcsolódj az internethez, majd próbáld újra.");
      if (window.NapiCustomerDirectory?.hasSession?.()) {
        await syncCustomerDirectory();
        await waitForCurrentCloudSync();
        await pullSharedData({ initial: true, throwOnError: true });
        if (dirty) {
          saveDataLocally();
          await pushCurrentState({ throwOnError: true });
          markSaved();
        }
      }
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration) await registration.update();
      }
      allowPageReload = true;
      window.location.reload();
    } catch (error) {
      button.disabled = false; button.textContent = "⟳ Frissítés";
      toast(`A frissítés nem sikerült: ${readableError(error)}`, true);
    }
  }
  function downloadData() {
    upsertWorkingPlan();
    downloadBlob(createDataZip(data), DATA_FILE_NAME);
    markSaved(); toast("Az adatfájl letöltődött.");
  }
  function downloadBlob(blob, filename) {
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = filename; link.click(); URL.revokeObjectURL(link.href);
  }
  function exportPeriod(period) {
    upsertWorkingPlan();
    const reference = workingPlan.date;
    let plans = data.plans;
    let suffix = "teljes";
    if (period === "week") {
      const from = startOfWeek(reference); const to = dateOffset(from, 6);
      plans = plans.filter(plan => plan.date >= from && plan.date <= to); suffix = `het-${from}`;
    } else if (period === "month") {
      const month = reference.slice(0, 7); plans = plans.filter(plan => plan.date.startsWith(month)); suffix = `honap-${month}`;
    } else if (period === "year") {
      const year = reference.slice(0, 4); plans = plans.filter(plan => plan.date.startsWith(year)); suffix = `ev-${year}`;
    }
    const payload = { ...deepCopy(data), exportType: period, exportedAt: new Date().toISOString(), plans: deepCopy(plans) };
    downloadBlob(createDataZip(payload, `diszkertek-napi-${suffix}.json`), `diszkertek-napi-${suffix}.zip`);
    toast(`${period === "week" ? "A heti" : period === "month" ? "A havi" : period === "year" ? "Az éves" : "A teljes"} adatfájl letöltődött.`);
  }
  function planMatchesPeriod(plan, period, reference) {
    if (period === "week") { const from = startOfWeek(reference); return plan.date >= from && plan.date <= dateOffset(from, 6); }
    if (period === "month") return plan.date.startsWith(reference.slice(0, 7));
    if (period === "year") return plan.date.startsWith(reference.slice(0, 4));
    return true;
  }
  function deletePeriod(period) {
    const labels = { week: "kiválasztott hét", month: "kiválasztott hónap", year: "kiválasztott év", all: "összes napi terv" };
    const matching = data.plans.filter(plan => planMatchesPeriod(plan, period, workingPlan.date));
    if (!matching.length) { toast("Ebben az időszakban nincs törölhető napi terv."); return; }
    if (!confirm(`Biztosan törlöd a(z) ${labels[period]} terveit (${matching.length} nap)? Az előjegyzések és emlékeztetőik megmaradnak. A törlés előtt töltsd le az adatmentést.`)) return;
    const dates = new Set(matching.map(plan => plan.date)); data.plans = data.plans.filter(plan => !dates.has(plan.date));
    data.plans.push(...matching.filter(plan => plan.workItems?.length).map(plan => window.NapiDomain.clearDailyTasks(plan)));
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
    syncDeletedDates([...dates]);
    if (dates.has(workingPlan.date)) { localStorage.removeItem(RECOVERY_KEY); dirty = false; loadPlan(workingPlan.date, { preserveCalendarPosition: true }); }
    else { renderWeek(); renderMonth(); }
    toast(`${matching.length} napi terv törölve.`); $("#downloadsDialog").close();
  }
  async function importDataFile(file) {
    try {
      const imported = await readDataArchive(file);
      if (dirty && !confirm("A megnyitott adatfájl módosítja a mostani adatokat. Folytatod?")) return;
      const partial = Boolean(imported.exportType && imported.exportType !== "all");
      const previousConfig = sharedConfigPayload();
      const result = window.NapiDomain.persistImportedData(localStorage, LOCAL_DATA_KEY, data, normalizeData(imported), partial);
      data = result.data;
      result.planDates.forEach(date => { pendingCloudPlanDates.add(date); pendingCloudDeletedDates.delete(date); pendingCloudWorkItemDates.delete(date); });
      result.deletedDates.forEach(date => { pendingCloudDeletedDates.add(date); pendingCloudPlanDates.delete(date); pendingCloudWorkItemDates.delete(date); });
      persistPendingPlanDates(); persistPendingWorkItemDates(); persistPendingDeletionDates();
      if (result.configChanged) markConfigDirty(window.NapiDomain.configChangesBetween(previousConfig, sharedConfigPayload(), { deleteMissing: true }), "Az importált törzsadatok szinkronizálása folyamatban");
      data.updatedAt = new Date().toISOString();
      localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
      loadPlan($("#planDate").value || isoToday());
      markSaved(); queueCloudSync(0); toast("Az adatfájl megnyílt és tartósan mentve lett."); $("#fileFallbackDialog").close();
    } catch (error) { toast(`Az adatfájl nem nyitható meg: ${readableError(error)}`, true); }
  }

  function upsertWorkingPlan() {
    workingPlan.updatedAt = new Date(Math.max(Date.now(), timestampValue(workingPlan.updatedAt) + 1)).toISOString();
    const index = data.plans.findIndex(plan => plan.date === workingPlan.date);
    const clean = deepCopy(workingPlan);
    if (index >= 0) data.plans[index] = clean; else data.plans.push(clean);
    data.plans.sort((a, b) => b.date.localeCompare(a.date));
  }
  function materializeRecurrence(recurrence) {
    const frequency = recurrence.frequency || "weekly";
    const dates = [];
    if (frequency === "custom") dates.push(...(recurrence.customDates || []).filter(date => date >= recurrence.startDate && date <= recurrence.endDate));
    else if (frequency === "monthly") {
      let cursor = `${recurrence.startDate.slice(0, 7)}-01`; let guard = 0;
      while (cursor <= recurrence.endDate && guard < 36) {
        const [year, month] = cursor.split("-").map(Number); const lastDay = new Date(year, month, 0).getDate();
        const date = `${cursor.slice(0, 7)}-${String(Math.min(Number(recurrence.monthDay || recurrence.startDate.slice(8, 10)), lastDay)).padStart(2, "0")}`;
        if (date >= recurrence.startDate && date <= recurrence.endDate) dates.push(date);
        cursor = new Date(year, month, 1); cursor = new Date(cursor.getTime() - cursor.getTimezoneOffset() * 60000).toISOString().slice(0, 10); guard += 1;
      }
    } else {
      let date = recurrence.startDate; let guard = 0;
      while (date <= recurrence.endDate && guard < 750) {
        const daysFromStart = Math.round((dateFromISO(date) - dateFromISO(recurrence.startDate)) / 86400000);
        const intervalWeeks = frequency === "biweekly" ? 2 : 1;
        if (dateFromISO(date).getDay() === Number(recurrence.weekday) && Math.floor(daysFromStart / 7) % intervalWeeks === 0) dates.push(date);
        date = dateOffset(date, 1); guard += 1;
      }
    }
    [...new Set(dates)].sort().forEach(date => {
      let plan = data.plans.find(item => item.date === date);
      if (!plan) { plan = blankPlan(date); data.plans.push(plan); }
      if (!plan.tasks.some(task => task.recurrenceId === recurrence.id)) {
        const task = blankTask(); task.recurrenceId = recurrence.id; task.customerName = recurrence.customerName; task.address = recurrence.address; task.startTime = recurrence.startTime || "";
        const template = recurrence.templateId ? byId(data.templates, recurrence.templateId) : null;
        task.jobs = [{ id: uid(), templateId: template?.id || null, name: recurrence.jobName, note: template?.note || "", steps: deepCopy(template?.steps || []) }];
        task.toolIds = deepCopy(template?.toolIds || []); task.toolIds.forEach(id => { task.toolQuantities[id] = "1"; });
        task.materials = deepCopy(template?.materials || []); plan.tasks.push(task); plan.updatedAt = new Date().toISOString();
        if (date === workingPlan.date && !workingPlan.tasks.some(item => item.recurrenceId === recurrence.id)) workingPlan.tasks.push(deepCopy(task));
        pendingCloudPlanDates.add(date);
      }
    });
    data.plans.sort((a, b) => b.date.localeCompare(a.date));
  }
  function removeRecurrence(id) {
    data.recurrences = data.recurrences.filter(item => item.id !== id);
    workingPlan.tasks = workingPlan.tasks.filter(task => task.recurrenceId !== id);
    data.plans.forEach(plan => {
      if (!plan.tasks.some(task => task.recurrenceId === id)) return;
      plan.tasks = plan.tasks.filter(task => task.recurrenceId !== id); plan.updatedAt = new Date().toISOString();
      if (planHasContent(plan)) pendingCloudPlanDates.add(plan.date);
      else pendingCloudDeletedDates.add(plan.date);
    });
    data.plans = data.plans.filter(plan => planHasContent(plan));
    persistPendingPlanDates();
  }
  function setWeekAnchor(date) { weekAnchor = date; try { sessionStorage.setItem(WEEK_ANCHOR_KEY, date); } catch (_) { /* A nézet ettől még használható. */ } }
  function setMonthAnchor(month) { monthAnchor = month; try { sessionStorage.setItem(MONTH_ANCHOR_KEY, month); } catch (_) { /* A nézet ettől még használható. */ } }
  function loadPlan(date, { preserveCalendarPosition = false, preserveEditorState = false } = {}) {
    const keepEditor = preserveEditorState && workingPlan.date === date;
    const previousTaskIds = new Set(workingPlan.tasks.map(task => task.id));
    const stored = data.plans.find(plan => plan.date === date);
    workingPlan = stored ? deepCopy(stored) : blankPlan(date);
    activeTaskId = keepEditor ? (workingPlan.tasks.some(task => task.id === activeTaskId) ? activeTaskId : null) : (stored ? null : (workingPlan.tasks[0]?.id || null));
    collapsedTaskIds = new Set(keepEditor ? workingPlan.tasks.filter(task => !previousTaskIds.has(task.id) || collapsedTaskIds.has(task.id)).map(task => task.id) : (stored ? workingPlan.tasks.map(task => task.id) : []));
    $("#planDate").value = date;
    $("#meetingInput").value = workingPlan.meeting ?? DEFAULT_MEETING;
    $("#stopsInput").value = workingPlan.stops ?? DEFAULT_STOPS;
    $("#generalNoteInput").value = workingPlan.generalNote || "";
    if (!preserveCalendarPosition) { setWeekAnchor(date); setMonthAnchor(date.slice(0, 7)); }
    dirty = false;
    $("#saveState").textContent = stored ? "Betöltve • nincs mentetlen módosítás" : "Új napi terv";
    renderWorkItems();
    renderTasks();
    renderPrintView();
    refreshActionPlanOptions();
    if ($("#weekView").open) renderWeek();
    if ($("#monthView")?.open) renderMonth();
  }
  function changeDate(date) {
    if (dirty && !confirm("A dátumváltás elveti a még nem mentett módosításokat. Folytatod?")) { $("#planDate").value = workingPlan.date; return; }
    loadPlan(date);
  }

  function makeChip(label, pressed, className, attributes = {}) {
    const button = document.createElement("button"); button.type = "button"; button.className = `choice-chip ${className || ""}`.trim(); button.textContent = label; button.setAttribute("aria-pressed", String(Boolean(pressed)));
    button.title = pressed ? "Kattints újra a kijelölés levételéhez" : "Kattints a kiválasztáshoz";
    Object.entries(attributes).forEach(([key, value]) => { if (key === "style") button.setAttribute("style", value); else button.dataset[key] = value; });
    return button;
  }
  function renderMaterial(container, material, index) {
    const row = $("#materialTemplate").content.firstElementChild.cloneNode(true); row.dataset.materialIndex = index;
    row.classList.toggle("is-preset", Boolean(material.materialId));
    row.querySelector(".material-source").value = material.source || ""; row.querySelector(".material-name").value = material.name || ""; row.querySelector(".material-quantity").value = material.quantity || ""; row.querySelector(".material-unit").value = material.unit || "";
    if (material.materialId) [".material-name", ".material-unit"].forEach(selector => { row.querySelector(selector).readOnly = true; });
    container.append(row);
  }
  function tasksByTeam(plan = workingPlan) {
    const groups = [];
    plan.tasks.forEach(task => {
      const teamId = task.teamId || task.id;
      let group = groups.find(item => item.id === teamId);
      if (!group) { group = { id: teamId, tasks: [] }; groups.push(group); }
      group.tasks.push(task);
    });
    return groups;
  }
  function planHasTasks(plan) { return Boolean(plan && Array.isArray(plan.tasks) && plan.tasks.length); }
  function planHasContent(plan) {
    return Boolean(plan && (planHasTasks(plan) || plan.workItems?.length || String(plan.generalNote || "").trim() || plan.meeting !== DEFAULT_MEETING || plan.stops !== DEFAULT_STOPS));
  }
  function vehicleNumberingKey(task) {
    return `team:${task.teamId || task.id}`;
  }
  function clientNumberForVehicle(task, plan = workingPlan) {
    const key = vehicleNumberingKey(task); let number = 0;
    for (const item of plan.tasks) {
      if (vehicleNumberingKey(item) === key) number += 1;
      if (item === task) return number || 1;
    }
    return 1;
  }
  function taskEntryLabel(task) { return task?.entryType === "todo" ? "Teendő" : "Ügyfél"; }
  function taskDisplayName(task) { return task?.customerName || (task?.entryType === "todo" ? taskJobs(task)[0]?.name || "Nincs megnevezve" : "Nincs kiválasztva"); }
  function clientIndexInTeam(task) { return tasksByTeam().find(group => group.id === (task.teamId || task.id))?.tasks.indexOf(task) ?? 0; }
  function taskJobs(task) { return Array.isArray(task.jobs) ? task.jobs : []; }
  function selectedJobNames(task) { return taskJobs(task).map(job => job.name).filter(Boolean); }
  function cleanStep(value) { return String(value || "").trim().replace(/^\d+[.)]\s*/, ""); }
  function renderJobRows(container, task) {
    const jobs = taskJobs(task);
    if (!jobs.length) {
      container.innerHTML = `<p class="empty-detail">Még nincs feladat hozzáadva.</p>`;
      return;
    }
    jobs.forEach(job => {
      const block = document.createElement("div");
      block.className = "job-row";
      block.dataset.jobId = job.id;
      const template = job.templateId ? byId(data.templates, job.templateId) : null;
      block.innerHTML = `<div class="job-row-template"><small>Sablon</small><strong>${escapeHTML(template?.name || "Egyedi feladat")}</strong></div><label>Feladat megnevezése<input class="form-control job-name-input" data-job-id="${escapeHTML(job.id)}" maxlength="120" placeholder="Feladat megnevezése"></label><label class="job-description-field">Feladat leírása<textarea class="form-control job-note-input" data-job-id="${escapeHTML(job.id)}" rows="2" maxlength="1000" placeholder="Mit kell elvégezni?"></textarea></label><div class="job-row-actions">${job.steps?.length ? `<button class="icon-button job-info-button" type="button" data-job-info="${escapeHTML(job.id)}" aria-label="Hasznos tudnivalók" data-tooltip="Hasznos tudnivalók">i</button>` : ""}<button class="icon-button danger remove-job-button" type="button" data-remove-job="${escapeHTML(job.id)}" aria-label="Feladat törlése" data-tooltip="Feladat törlése">×</button></div>`;
      block.querySelector(".job-name-input").value = job.name || "";
      block.querySelector(".job-note-input").value = job.note || "";
      container.append(block);
    });
  }
  function renderTask(task, index, clientIndex, firstInTeam) {
    const card = $("#taskTemplate").content.firstElementChild.cloneNode(true); card.dataset.taskId = task.id;
    card.classList.toggle("is-active", task.id === activeTaskId); card.querySelector(".active-badge").hidden = task.id !== activeTaskId;
    card.classList.toggle("is-collapsed", collapsedTaskIds.has(task.id));
    card.querySelector(".edit-task").textContent = collapsedTaskIds.has(task.id) ? "Szerkesztés" : "Visszacsukás";
    card.querySelector(".edit-task").setAttribute("aria-expanded", String(!collapsedTaskIds.has(task.id)));
    applyTaskVehicleTheme(card, task);
    card.querySelector(".task-number").textContent = `${clientIndex + 1}.`;
    updateTaskSummary(card, task, clientIndex);
    const groupTasks = workingPlan.tasks.filter(item => (item.teamId || item.id) === (task.teamId || task.id));
    const teamIndex = groupTasks.indexOf(task);
    card.querySelector(".move-up").disabled = teamIndex === 0; card.querySelector(".move-down").disabled = teamIndex === groupTasks.length - 1;
    const isTodo = task.entryType === "todo";
    card.querySelector(".expectations").hidden = isTodo;
    card.querySelector(".task-entry-type").value = isTodo ? "todo" : "customer";
    card.querySelector(".customer-picker-label").textContent = isTodo ? "Hely vagy ügyfél keresése" : "Ügyfél keresése";
    card.querySelector(".customer-input").setAttribute("aria-label", isTodo ? "Hely vagy ügyfél keresése" : "Ügyfél keresése");
    card.querySelector(".worklog-option").hidden = isTodo;
    card.querySelector(".customer-input").value = task.customerName || ""; card.querySelector(".address-input").value = task.address || "";
    card.querySelector(".start-time-input").value = task.startTime || "";
    card.querySelector(".extra-tools-input").value = task.extraTools || ""; card.querySelector(".notes-input").value = task.notes || "";
    card.querySelector(".worklog-required").checked = task.workLogRequired !== false;
    const workerContainer = card.querySelector(".worker-chips");
    activeSorted(data.workers).forEach(worker => workerContainer.append(makeChip(worker.name, task.workerIds.includes(worker.id), "worker-chip", { group: "worker", id: worker.id, style: `--worker-color:${worker.color};--chip-text:${bestTextColor(worker.color)}` })));
    const vehicleContainer = card.querySelector(".vehicle-chips");
    activeSorted(data.vehicles).forEach(vehicle => {
      const theme = vehicleTheme(vehicle);
      vehicleContainer.append(makeChip(vehicle.name, task.vehicleIds.includes(vehicle.id), "vehicle-chip", { group: "vehicle", id: vehicle.id, style: `--vehicle-color:${theme.background};--vehicle-accent:${theme.accent};--vehicle-chip-text:${theme.text}` }));
    });
    if (!firstInTeam) {
      card.querySelector(".vehicle-chips")?.closest(".task-step")?.remove();
      card.querySelector(".worker-chips")?.closest(".task-step")?.remove();
    }
    const jobCount = taskJobs(task).length; card.querySelector(".job-count").textContent = jobCount ? `${jobCount} feladat` : "Nincs hozzáadva";
    renderJobRows(card.querySelector(".jobs-list"), task);
    const toolContainer = card.querySelector(".tool-chips");
    activeSorted(data.tools).forEach(tool => toolContainer.append(makeChip(tool.name, task.toolIds.includes(tool.id), "", { group: "tool", id: tool.id })));
    renderToolQuantities(card.querySelector(".tool-quantities"), task);
    const materialChipContainer = card.querySelector(".material-chips");
    activeSorted(data.materials).forEach(material => materialChipContainer.append(makeChip(material.name, task.materials.some(item => searchKey(item.name) === searchKey(material.name)), "", { materialId: material.id })));
    const materials = card.querySelector(".materials-list"); (task.materials || []).forEach((material, materialIndex) => renderMaterial(materials, material, materialIndex));
    renderRatingSelect(card.querySelector(".work-intensity"), task.workIntensity, INTENSITY_DESCRIPTIONS);
    renderRatingSelect(card.querySelector(".work-quality"), task.workQuality, QUALITY_DESCRIPTIONS);
    updateRatingDescriptions(card, task);
    return card;
  }
  function renderToolQuantities(container, task) {
    container.innerHTML = task.toolIds.map(id => {
      const tool = byId(data.tools, id); if (!tool) return "";
      return `<label class="tool-quantity-row"><span>${escapeHTML(tool.name)}</span><input class="form-control tool-quantity-input" data-tool-id="${escapeHTML(id)}" value="${escapeHTML(task.toolQuantities?.[id] || "1")}" maxlength="20" inputmode="decimal" aria-label="${escapeHTML(tool.name)} mennyisége"><b>db</b></label>`;
    }).join("");
  }
  function renderRatingSelect(select, selected, descriptions) {
    select.innerHTML = Object.keys(descriptions).map(value => `<option value="${value}" ${Number(value) === validRating(selected) ? "selected" : ""}>${value} – ${escapeHTML(descriptions[value].split(" – ")[0])}</option>`).join("");
  }
  function updateRatingDescriptions(card, task) {
    card.querySelector(".intensity-description").textContent = INTENSITY_DESCRIPTIONS[validRating(task.workIntensity)];
    card.querySelector(".quality-description").textContent = QUALITY_DESCRIPTIONS[validRating(task.workQuality)];
  }
  function bestTextColor(hex) {
    const raw = String(hex || "#000000").replace("#", "");
    if (raw.length !== 6) return "#fff";
    const [r, g, b] = [raw.slice(0, 2), raw.slice(2, 4), raw.slice(4, 6)].map(value => parseInt(value, 16));
    return (r * 299 + g * 587 + b * 114) / 1000 > 155 ? "#172019" : "#fff";
  }
  function validWorkerColor(value) { return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : "#2f6944"; }
  function validVehicleColor(value, index = 0) { return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : vehiclePalette[Math.max(0, index) % vehiclePalette.length]; }
  function mixHex(color, target, amount) {
    const channels = hex => [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map(value => parseInt(value, 16));
    const source = channels(color); const destination = channels(target);
    return `#${source.map((value, index) => Math.round(value + (destination[index] - value) * amount).toString(16).padStart(2, "0")).join("")}`;
  }
  function vehicleTheme(vehicle) {
    const index = Math.max(0, data.vehicles.findIndex(item => item.id === vehicle?.id));
    const color = validVehicleColor(vehicle?.color, index);
    return { background: mixHex(color, "#ffffff", .72), header: mixHex(color, "#ffffff", .48), border: color, accent: mixHex(color, "#000000", .2), text: bestTextColor(mixHex(color, "#000000", .2)) };
  }
  function applyTaskVehicleTheme(card, task) {
    const vehicle = (task.vehicleIds || []).map(id => byId(data.vehicles, id)).find(Boolean);
    const theme = vehicle ? vehicleTheme(vehicle) : { background: "#edf2eb", header: "#e2e9df", border: "#7b8e7e" };
    card.style.setProperty("--task-color", theme.background);
    card.style.setProperty("--task-header-color", theme.header);
    card.style.setProperty("--task-border-color", theme.border);
    card.classList.toggle("has-vehicle", Boolean(vehicle));
  }
  function renderWorkItems() {
    const items = workingPlan.workItems || [];
    $("#workInboxEmpty").hidden = items.length > 0;
    $("#workInboxList").innerHTML = window.NapiDomain.renderWorkItemsHTML(items, WORK_ITEM_TYPES, workingPlan.date);
  }
  function renderTasks() {
    $("#tasksHeading").textContent = workingPlan.date === isoToday() ? "Mai nap feladatai" : "A kiválasztott nap feladatai";
    $("#tasksDate").textContent = formatDate(workingPlan.date);
    const list = $("#taskList");
    const anchorCard = document.activeElement?.closest?.(".task-card") || (activeTaskId ? list.querySelector(`[data-task-id="${CSS.escape(activeTaskId)}"]`) : null);
    const anchorTaskId = anchorCard?.dataset.taskId || null;
    const anchorTop = anchorCard?.getBoundingClientRect().top ?? null;
    const hadCards = Boolean(list.querySelector(".task-card"));
    const openDetails = new Map([...list.querySelectorAll(".task-card details[open]")].map(detail => [`${detail.closest(".task-card").dataset.taskId}:${detail.dataset.detail}`, true]));
    list.innerHTML = "";
    tasksByTeam().forEach(group => {
      const representative = group.tasks[0]; const { workers, vehicles } = taskPeopleAndVehicle(representative);
      const vehicle = (representative.vehicleIds || []).map(id => byId(data.vehicles, id)).find(Boolean);
      const theme = vehicle ? vehicleTheme(vehicle) : { background: "#edf2eb", border: "#7b8e7e", accent: "#173f2b" };
      const block = document.createElement("section"); block.className = "team-block"; block.dataset.teamId = group.id;
      block.style.cssText = `--team-color:${theme.background};--team-border:${theme.border};--team-accent:${theme.accent}`;
      block.innerHTML = `<header class="team-block-header"><div><h3>${escapeHTML(vehicles.join(" + ") || "Új autó / csapat")}</h3><p>${escapeHTML(workers.length ? `Dolgozók: ${workers.join(", ")}` : "Válaszd ki a dolgozókat")}</p></div><div class="team-header-actions"><strong>${group.tasks.length} napi tétel</strong><button type="button" class="team-delete-button" data-remove-team="${escapeHTML(group.id)}">Autó / csapat törlése</button></div></header><div class="task-list-inner"></div><button class="team-add-customer" type="button" data-add-team-customer="${escapeHTML(group.id)}">＋ Következő napi tétel ehhez az autóhoz</button>`;
      const inner = block.querySelector(".task-list-inner");
      group.tasks.forEach((task, teamIndex) => inner.append(renderTask(task, workingPlan.tasks.indexOf(task), clientNumberForVehicle(task) - 1, teamIndex === 0)));
      list.append(block);
    });
    if (hadCards) list.querySelectorAll(".task-card details").forEach(detail => { detail.open = openDetails.has(`${detail.closest(".task-card").dataset.taskId}:${detail.dataset.detail}`); });
    $("#emptyState").hidden = workingPlan.tasks.length > 0;
    $("#addTaskBottomButton").hidden = workingPlan.tasks.length === 0;
    $("#deleteDayButton").hidden = !planHasContent(workingPlan);
    updateCustomerDirectoryButtons();
    if (anchorTaskId && anchorTop !== null) {
      const replacement = list.querySelector(`[data-task-id="${CSS.escape(anchorTaskId)}"]`);
      if (replacement) window.scrollBy(0, replacement.getBoundingClientRect().top - anchorTop);
    }
  }
  function findTaskFromElement(element) { return workingPlan.tasks.find(task => task.id === element.closest(".task-card")?.dataset.taskId); }
  function captureTaskEditorState(root = $("#taskList")) {
    let changed = false;
    [["#meetingInput", "meeting"], ["#stopsInput", "stops"], ["#generalNoteInput", "generalNote"]].forEach(([selector, field]) => {
      const input = $(selector);
      if (input && input.value !== workingPlan[field]) { workingPlan[field] = input.value; changed = true; }
    });
    root?.querySelectorAll(".task-card").forEach(card => {
      const task = findTaskFromElement(card); if (!task) return;
      const before = JSON.stringify(task);
      const customerInput = card.querySelector(".customer-input");
      if (customerInput && customerInput.value !== task.customerName) {
        task.customerId = null; task.locationId = null; task.customerName = customerInput.value;
      }
      task.entryType = card.querySelector(".task-entry-type")?.value === "todo" ? "todo" : "customer";
      task.address = card.querySelector(".address-input")?.value ?? task.address;
      task.startTime = card.querySelector(".start-time-input")?.value ?? task.startTime;
      task.extraTools = card.querySelector(".extra-tools-input")?.value ?? task.extraTools;
      task.notes = card.querySelector(".notes-input")?.value ?? task.notes;
      task.workIntensity = validRating(card.querySelector(".work-intensity")?.value ?? task.workIntensity);
      task.workQuality = validRating(card.querySelector(".work-quality")?.value ?? task.workQuality);
      const workLog = card.querySelector(".worklog-required");
      if (workLog) task.workLogRequired = workLog.checked;
      card.querySelectorAll(".tool-quantity-input").forEach(input => { task.toolQuantities[input.dataset.toolId] = input.value; });
      card.querySelectorAll(".job-row[data-job-id]").forEach(row => {
        const job = taskJobs(task).find(item => item.id === row.dataset.jobId); if (!job) return;
        job.name = row.querySelector(".job-name-input")?.value ?? job.name;
        job.note = row.querySelector(".job-note-input")?.value ?? job.note;
      });
      card.querySelectorAll(".material-row[data-material-index]").forEach(row => {
        const material = task.materials[Number(row.dataset.materialIndex)]; if (!material) return;
        material.source = row.querySelector(".material-source")?.value ?? material.source;
        material.name = row.querySelector(".material-name")?.value ?? material.name;
        material.quantity = row.querySelector(".material-quantity")?.value ?? material.quantity;
        material.unit = row.querySelector(".material-unit")?.value ?? material.unit;
      });
      if (JSON.stringify(task) !== before) changed = true;
    });
    return changed;
  }
  function setActiveTask(card, task) {
    if (!card || !task || activeTaskId === task.id) return;
    activeTaskId = task.id;
    document.querySelectorAll(".task-card").forEach(item => {
      const active = item.dataset.taskId === activeTaskId; item.classList.toggle("is-active", active); item.querySelector(".active-badge").hidden = !active;
    });
  }
  function taskPeopleAndVehicle(task) {
    return {
      workers: (task.workerIds || []).map(id => byId(data.workers, id)?.name).filter(Boolean),
      vehicles: (task.vehicleIds || []).map(id => byId(data.vehicles, id)?.name).filter(Boolean)
    };
  }
  function updateTaskSummary(card, task, index = clientNumberForVehicle(task) - 1) {
    const { workers, vehicles } = taskPeopleAndVehicle(task);
    card.querySelector(".task-number").textContent = `${index + 1}.`;
    const vehicleSummary = card.querySelector(".task-summary"); const workerSummary = card.querySelector(".task-team-summary");
    vehicleSummary.textContent = vehicles.join(" + "); vehicleSummary.hidden = vehicles.length === 0;
    workerSummary.textContent = workers.length ? `Dolgozók: ${workers.join(", ")}` : ""; workerSummary.hidden = workers.length === 0;
    card.querySelector(".task-entry-label").textContent = taskEntryLabel(task);
    card.querySelector(".task-client-name").textContent = taskDisplayName(task);
    card.querySelector(".task-client-address").textContent = task.address || "Nincs megadva";
  }
  function toggleInList(list, id) { const index = list.indexOf(id); if (index >= 0) list.splice(index, 1); else list.push(id); }
  function toggleTemplate(task, template) {
    const jobs = taskJobs(task); const selectedIndex = jobs.findIndex(job => job.templateId === template.id);
    if (selectedIndex >= 0) jobs.splice(selectedIndex, 1);
    else {
      jobs.push({ id: uid(), templateId: template.id, name: template.name, note: template.note || "", steps: deepCopy(template.steps || []) });
      task.toolIds = [...new Set([...(task.toolIds || []), ...(template.toolIds || [])])];
      task.toolIds.forEach(id => { if (!task.toolQuantities[id]) task.toolQuantities[id] = "1"; });
      (template.materials || []).forEach(material => {
        if (!task.materials.some(item => searchKey(item.name) === searchKey(material.name))) task.materials.push(normalizeMaterialItem(material));
      });
    }
    markDirty("Feladatlista módosítva • mentés szükséges"); renderTasks();
  }
  function addTemplateJob(task, template) {
    if (taskJobs(task).some(job => job.templateId === template.id)) { toast("Ez a sablon már szerepel ennél a napi tételnél.", true); return; }
    task.jobs.push({ id: uid(), templateId: template.id, name: template.name, note: template.note || "", steps: deepCopy(template.steps || []) });
    task.toolIds = [...new Set([...(task.toolIds || []), ...(template.toolIds || [])])];
    task.toolIds.forEach(id => { if (!task.toolQuantities[id]) task.toolQuantities[id] = "1"; });
    (template.materials || []).forEach(material => {
      if (!task.materials.some(item => searchKey(item.name) === searchKey(material.name))) task.materials.push(normalizeMaterialItem(material));
    });
    markDirty("Sablon hozzáadva • mentés szükséges"); renderTasks();
  }
  function templateMatches(query, showAll = false) {
    const needle = searchKey(query);
    if (!showAll && needle.length < 2) return [];
    return activeSorted(data.templates).filter(template => !needle || searchKey(`${template.name} ${template.note || ""}`).includes(needle)).slice(0, 12);
  }
  function showTemplateSuggestions(card, query, showAll = false) {
    closeTemplateSuggestions();
    const box = card.querySelector(".job-template-suggestions"); const matches = templateMatches(query, showAll);
    box.innerHTML = matches.map(template => `<button type="button" data-template-choice="${escapeHTML(template.id)}"><b>${escapeHTML(template.name)}</b>${template.note ? `<small>${escapeHTML(template.note)}</small>` : ""}</button>`).join("");
    box.hidden = matches.length === 0;
    card.querySelector(".job-template-dropdown").setAttribute("aria-expanded", String(!box.hidden));
  }
  function closeTemplateSuggestions() {
    document.querySelectorAll(".job-template-suggestions").forEach(box => {
      box.hidden = true;
      box.closest(".job-template-picker").querySelector(".job-template-dropdown").setAttribute("aria-expanded", "false");
    });
  }
  function addCustomJob(task, name, note = "") {
    const cleanedName = String(name || "").trim();
    const job = { id: uid(), templateId: null, name: cleanedName, note: String(note || "").trim(), steps: [] };
    task.jobs.push(job);
    markDirty("Az egyszeri feladat hozzáadva • mentés szükséges"); renderTasks();
    requestAnimationFrame(() => $("#taskList").querySelector(`[data-task-id="${CSS.escape(task.id)}"] [data-job-id="${CSS.escape(job.id)}"] .job-name-input`)?.focus());
  }
  function updateCustomerDirectoryButtons() {
    const connected = Boolean(window.NapiCustomerDirectory?.hasSession?.());
    const sessionButton = $("#sessionButton");
    if (sessionButton) {
      sessionButton.textContent = connected ? "↪ Kilépés" : "🔑 Belépés";
      sessionButton.title = connected ? "Kilépés a közös szinkronból ezen az eszközön" : "Belépés a közös szinkronba";
    }
    document.querySelectorAll(".add-customer").forEach(button => {
      button.hidden = connected;
      button.textContent = "🔒 Közös adatok csatlakoztatása";
    });
    $("#syncConnectionNotice").hidden = connected;
  }
  function openCustomerAuth() {
    const api = window.NapiCustomerDirectory;
    if (!api) { toast("Az ügyféllista-kapcsolat nem tölthető be.", true); return; }
    const form = $("#customerAuthForm");
    form.elements.pin.value = "";
    $("#customerAuthMessage").textContent = "";
    $("#customerAuthDialog").showModal();
    setTimeout(() => form.elements.pin.focus(), 0);
  }
  function customerDirectoryEntryForTask(task) {
    if (task.locationId) return customerDirectory.find(item => item.locationId === task.locationId) || null;
    if (!task.customerId) return null;
    const matches = customerDirectory.filter(item => item.customerId === task.customerId);
    return matches.find(item => searchKey(item.address) === searchKey(task.address)) || (matches.length === 1 ? matches[0] : null);
  }
  function reconcileCustomerSnapshots() {
    const changedDates = new Set();
    const updatePlan = plan => (plan.tasks || []).forEach(task => {
      const current = customerDirectoryEntryForTask(task);
      if (!current) return;
      if (task.customerName !== current.name || task.address !== current.address || task.locationId !== current.locationId) {
        task.customerName = current.name; task.address = current.address; task.locationId = current.locationId; changedDates.add(plan.date);
      }
    });
    data.plans.forEach(updatePlan);
    updatePlan(workingPlan);
    return changedDates;
  }
  async function syncCustomerDirectory({ notify = false } = {}) {
    const api = window.NapiCustomerDirectory;
    if (!api || customerDirectorySyncing) return false;
    if (!api.hasSession()) {
      customerDirectoryState = customerDirectory.length ? "cache" : "disconnected";
      updateCustomerDirectoryButtons();
      if (notify) openCustomerAuth();
      return false;
    }
    if (!notify && customerDirectoryState === "ready" && Date.now() - customerDirectoryLastAttempt < 8000) return true;
    customerDirectoryLastAttempt = Date.now();
    customerDirectorySyncing = true;
    customerDirectoryState = "loading";
    updateCustomerDirectoryButtons();
    try {
      customerDirectory = await api.list();
      customerDirectoryState = "ready";
      customerDirectoryLastSync = new Date().toISOString();
      const changedSnapshotDates = reconcileCustomerSnapshots();
      if (changedSnapshotDates.size) {
        changedSnapshotDates.forEach(date => pendingCloudPlanDates.add(date));
        persistPendingPlanDates();
        data.updatedAt = new Date().toISOString(); localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data)); queueCloudSync();
      }
      if (changedSnapshotDates.size && !document.activeElement?.closest?.("#taskList .task-card")) renderTasks();
      else updateCustomerDirectoryButtons();
      if (activeSettingsTab === "customers" && $("#settingsDialog").open) renderSettings();
      if (notify) toast(`Az ügyféllista frissült: ${customerDirectory.length} cím elérhető.`);
      return true;
    } catch (error) {
      customerDirectoryState = customerDirectory.length ? "cache" : "error";
      updateCustomerDirectoryButtons();
      if (notify) toast(readableError(error), true);
      return false;
    } finally { customerDirectorySyncing = false; }
  }
  function customerDirectorySettingsHTML() {
    const connected = window.NapiCustomerDirectory?.hasSession?.();
    const lastSync = customerDirectoryLastSync ? new Date(customerDirectoryLastSync).toLocaleString("hu-HU", { dateStyle: "short", timeStyle: "short" }) : "még nem történt";
    const status = customerDirectoryState === "ready" ? "Csatlakoztatva" : customerDirectoryState === "loading" ? "Frissítés folyamatban…" : customerDirectory.length ? "Offline lista" : "Nincs csatlakoztatva";
    const grouped = new Map();
    customerDirectory.forEach(item => {
      if (!grouped.has(item.customerId)) grouped.set(item.customerId, { name: item.name, addresses: [] });
      if (item.address) grouped.get(item.customerId).addresses.push(item.address);
    });
    const customers = [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name, "hu"));
    const rows = customers.map(customer => `<div class="settings-row" data-settings-row data-search-key="${escapeHTML(searchKey(`${customer.name} ${customer.addresses.join(" ")}`))}"><div><strong>${escapeHTML(customer.name)}</strong><p>${escapeHTML(customer.addresses.join(" · ") || "Nincs megadott cím")}</p></div></div>`).join("");
    return `<div class="customer-directory-panel"><div><p class="directory-state"><span class="directory-dot ${customerDirectoryState === "ready" ? "ready" : ""}"></span><strong>${status}</strong> · utolsó frissítés: ${escapeHTML(lastSync)}</p><p>A lista a Munkalap jóváhagyott ügyfeleit és címeit mutatja. Új ügyfelet és módosítást a Munkalapban lehet rögzíteni.</p></div><div class="fallback-actions"><button class="btn btn-outline-green" type="button" data-customer-directory="${connected ? "refresh" : "connect"}">${connected ? "Lista frissítése" : "Csatlakoztatás"}</button>${connected ? `<button class="btn btn-soft" type="button" data-customer-directory="disconnect">Leválasztás</button>` : ""}</div></div>${searchableSettingsListHTML(rows || `<p>Nincs megjeleníthető ügyfél. Csatlakoztasd az ügyféllistát.</p>`, customers.length, "Mentett ügyfelek")}`;
  }
  function customerMatches(query, showAll = false) {
    const needle = searchKey(query);
    if (!showAll && needle.length < 2) return [];
    return activeSorted(customerDirectory).filter(customer => !needle || searchKey(`${customer.name} ${customer.address}`).includes(needle)).slice(0, 12);
  }
  function showCustomerSuggestions(card, query, showAll = false) {
    const box = card.querySelector(".customer-suggestions"); const matches = customerMatches(query, showAll);
    box.innerHTML = matches.map(customer => `<button type="button" data-customer-choice="${escapeHTML(customer.id)}"><b>${escapeHTML(customer.name)}</b><small>${escapeHTML(customer.address || "Nincs megadott cím")}</small></button>`).join("");
    box.hidden = matches.length === 0;
  }

  function workPlanForDate(date) {
    if (date === workingPlan.date) return workingPlan;
    const stored = data.plans.find(plan => plan.date === date);
    return stored ? deepCopy(stored) : blankPlan(date);
  }
  function persistWorkPlans(plans) {
    const byDate = new Map(plans.filter(Boolean).map(plan => [plan.date, plan]));
    byDate.forEach(plan => {
      plan.updatedAt = new Date(Math.max(Date.now(), timestampValue(plan.updatedAt) + 1)).toISOString();
      const index = data.plans.findIndex(item => item.date === plan.date);
      if (planHasContent(plan)) {
        const clean = deepCopy(plan);
        if (index >= 0) data.plans[index] = clean; else data.plans.push(clean);
        pendingCloudDeletedDates.delete(plan.date);
        pendingCloudPlanDates.add(plan.date);
        pendingCloudWorkItemDates.add(plan.date);
      } else {
        if (index >= 0) data.plans.splice(index, 1);
        pendingCloudPlanDates.delete(plan.date);
        pendingCloudWorkItemDates.delete(plan.date);
        pendingCloudDeletedDates.add(plan.date);
      }
    });
    const changedAt = [...byDate.values()].map(plan => plan.updatedAt).sort().at(-1) || new Date().toISOString();
    data.updatedAt = changedAt;
    data.plans.sort((a, b) => b.date.localeCompare(a.date));
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
    refreshActionPlanOptions();
    persistPendingPlanDates();
    persistPendingWorkItemDates();
    if (pendingCloudDeletedDates.size) localStorage.setItem(PENDING_DELETIONS_KEY, JSON.stringify([...pendingCloudDeletedDates]));
    else localStorage.removeItem(PENDING_DELETIONS_KEY);
    if (dirty) localStorage.setItem(RECOVERY_KEY, JSON.stringify({ savedAt: changedAt, data, workingPlan }));
    else localStorage.removeItem(RECOVERY_KEY);
    queueCloudSync(0);
  }
  function renderWorkCustomerOptions() {
    const seen = new Set();
    $("#workItemCustomerOptions").innerHTML = activeSorted(customerDirectory).filter(customer => {
      const key = `${searchKey(customer.name)}|${searchKey(customer.address)}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).map(customer => `<option value="${escapeHTML(customer.name)}" label="${escapeHTML(customer.address || "Nincs megadott cím")}"></option>`).join("");
  }
  function openWorkItemDialog(item = null, date = workingPlan.date) {
    editingWorkItemId = item?.id || null;
    editingWorkItemDate = item ? date : null;
    $("#workItemDialogTitle").textContent = item ? "Előjegyzés szerkesztése" : "Új előjegyzés";
    $("#workItemDate").value = item ? date : workingPlan.date;
    $("#workItemType").value = item?.type || "work";
    $("#workItemCustomer").value = item?.customerName || "";
    $("#workItemAddress").value = item?.address || "";
    $("#workItemNote").value = item?.note || "";
    $("#workItemReminderTime").value = "";
    $("#workItemAppointmentTime").value = item?.appointmentTime || "";
    editingReminderTimes = [...(item?.reminderTimes || [])];
    updateReminderEditor();
    $("#deleteWorkItemButton").hidden = !item;
    renderWorkCustomerOptions();
    $("#workItemDialog").showModal();
    $("#workItemCustomer").focus();
  }
  function closeWorkItemDialog() { $("#workItemDialog").close(); editingWorkItemId = null; editingWorkItemDate = null; editingReminderTimes = []; }
  function updateReminderEditor() {
    const enabled = ["survey", "meeting", "personal"].includes($("#workItemType").value);
    $("#workItemReminderEditor").hidden = !enabled;
    $("#workItemReminderTimes").innerHTML = editingReminderTimes.length
      ? editingReminderTimes.map(time => `<span class="reminder-time-chip">${escapeHTML(time)}<button type="button" data-remove-reminder="${escapeHTML(time)}" aria-label="${escapeHTML(time)} értesítés törlése">×</button></span>`).join("")
      : `<span class="field-help">Nincs beállított értesítés.</span>`;
  }
  async function deleteWorkItem(date, itemId) {
    const plan = workPlanForDate(date);
    const item = (plan.workItems || []).find(entry => entry.id === itemId);
    if (!item || !confirm(`Biztosan törlöd ezt a(z) ${WORK_ITEM_TYPES[item.type]?.label.toLocaleLowerCase("hu-HU") || "előjegyzést"}?`)) return false;
    plan.workItems = plan.workItems.filter(entry => entry.id !== itemId);
    plan.deletedWorkItemIds = [...new Set([...(plan.deletedWorkItemIds || []), itemId])];
    persistWorkPlans([plan]);
    renderWorkItems(); renderTasks(); renderWeek(); renderMonth();
    const synced = await pushCurrentState();
    toast(synced ? "Az előjegyzés minden eszközről törölve." : "Az előjegyzés helyben törölve. A közös törlés internetkapcsolatkor automatikusan befejeződik.", !synced);
    return true;
  }
  function openWorkAssignment(item) {
    assigningWorkItemId = item.id;
    $("#assignWorkItemSummary").textContent = `${item.customerName}${item.address ? ` – ${item.address}` : ""}`;
    const options = tasksByTeam().map(group => {
      const lead = group.tasks[0]; const { workers, vehicles } = taskPeopleAndVehicle(lead);
      return `<option value="${escapeHTML(group.id)}">${escapeHTML(vehicles.join(" + ") || "Autó nélkül")} – ${escapeHTML(workers.join(", ") || "nincs dolgozó")}</option>`;
    }).join("");
    $("#assignWorkItemTeam").innerHTML = `<option value="new">Új autó / külön csapat</option>${options}`;
    $("#assignWorkItemDialog").showModal();
  }
  function closeWorkAssignment() { $("#assignWorkItemDialog").close(); assigningWorkItemId = null; }

  $("#addWorkItemButton").addEventListener("click", () => openWorkItemDialog());
  document.querySelectorAll("[data-close-work-item]").forEach(button => button.addEventListener("click", closeWorkItemDialog));
  document.querySelectorAll("[data-close-work-assign]").forEach(button => button.addEventListener("click", closeWorkAssignment));
  $("#workItemType").addEventListener("change", updateReminderEditor);
  $("#addReminderTimeButton").addEventListener("click", () => {
    const time = $("#workItemReminderTime").value;
    if (!time) { toast("Válassz értesítési időpontot.", true); return; }
    editingReminderTimes = [...new Set([...editingReminderTimes, time])].sort();
    $("#workItemReminderTime").value = "";
    updateReminderEditor();
  });
  $("#workItemReminderTimes").addEventListener("click", async event => {
    const button = event.target.closest("[data-remove-reminder]");
    if (!button) return;
    editingReminderTimes = editingReminderTimes.filter(time => time !== button.dataset.removeReminder);
    updateReminderEditor();
    if (editingWorkItemId && editingWorkItemDate) {
      const plan = workPlanForDate(editingWorkItemDate);
      const item = (plan.workItems || []).find(entry => entry.id === editingWorkItemId);
      if (item) {
        item.reminderTimes = [...editingReminderTimes];
        persistWorkPlans([plan]);
        renderWorkItems(); renderWeek(); renderMonth();
        const synced = await pushCurrentState();
        toast(synced ? "A jelzési időpont törölve minden eszközről." : "A jelzési időpont törölve. A közös szinkron internetkapcsolatkor befejeződik.", !synced);
      }
    }
  });
  $("#deleteWorkItemButton").addEventListener("click", async () => {
    if (editingWorkItemId && editingWorkItemDate && await deleteWorkItem(editingWorkItemDate, editingWorkItemId)) closeWorkItemDialog();
  });
  $("#workItemCustomer").addEventListener("input", event => {
    const exact = customerDirectory.find(customer => searchKey(customer.name) === searchKey(event.target.value));
    if (exact && !$("#workItemAddress").value.trim()) $("#workItemAddress").value = exact.address || "";
  });
  $("#workItemForm").addEventListener("submit", event => {
    event.preventDefault();
    const targetDate = $("#workItemDate").value;
    const sourceDate = editingWorkItemDate;
    const sourcePlan = sourceDate ? workPlanForDate(sourceDate) : null;
    const existing = sourcePlan?.workItems?.find(item => item.id === editingWorkItemId);
    if (sourcePlan && editingWorkItemId) {
      sourcePlan.workItems = sourcePlan.workItems.filter(item => item.id !== editingWorkItemId);
      if (sourceDate !== targetDate) sourcePlan.deletedWorkItemIds = [...new Set([...(sourcePlan.deletedWorkItemIds || []), editingWorkItemId])];
    }
    const targetPlan = targetDate === sourceDate && sourcePlan ? sourcePlan : workPlanForDate(targetDate);
    targetPlan.workItems ||= [];
    const customerName = $("#workItemCustomer").value.trim();
    const address = $("#workItemAddress").value.trim();
    const directoryMatch = customerDirectory.find(customer => searchKey(customer.name) === searchKey(customerName) && (!address || searchKey(customer.address) === searchKey(address))) || customerDirectory.find(customer => searchKey(customer.name) === searchKey(customerName));
    const type = $("#workItemType").value;
    targetPlan.workItems.push({ id: existing?.id || uid(), type, customerId: directoryMatch?.customerId || null, locationId: directoryMatch?.locationId || null, customerName, address, note: $("#workItemNote").value.trim(), appointmentTime: ["survey", "meeting", "personal"].includes(type) ? $("#workItemAppointmentTime").value : "", reminderTimes: ["survey", "meeting", "personal"].includes(type) ? [...editingReminderTimes] : [] });
    persistWorkPlans([sourcePlan, targetPlan]);
    setWeekAnchor(targetDate); setMonthAnchor(targetDate.slice(0, 7));
    $("#weekView").open = true;
    renderWorkItems(); renderTasks(); renderWeek(); renderMonth();
    const moved = sourceDate && sourceDate !== targetDate;
    closeWorkItemDialog();
    $("#weekView").scrollIntoView({ behavior: "smooth", block: "start" });
    toast(moved ? "A bejegyzés átkerült a kiválasztott napra." : "A bejegyzés elmentve és szinkronizálásra került.");
  });
  $("#workInboxList").addEventListener("click", event => {
    const row = event.target.closest("[data-work-item-id]"); if (!row) return;
    const item = (workingPlan.workItems || []).find(entry => entry.id === row.dataset.workItemId); if (!item) return;
    if (event.target.closest(".work-edit")) { openWorkItemDialog(item); return; }
    if (event.target.closest(".work-assign")) { openWorkAssignment(item); return; }
    if (event.target.closest(".work-remove")) {
      deleteWorkItem(workingPlan.date, item.id);
    }
  });
  $("#assignWorkItemForm").addEventListener("submit", event => {
    event.preventDefault();
    const item = (workingPlan.workItems || []).find(entry => entry.id === assigningWorkItemId); if (!item) { closeWorkAssignment(); return; }
    const task = blankTask(); task.customerId = item.customerId; task.locationId = item.locationId; task.customerName = item.customerName; task.address = item.address; task.notes = item.note;
    const teamId = $("#assignWorkItemTeam").value;
    if (teamId !== "new") {
      const group = tasksByTeam().find(entry => entry.id === teamId);
      if (group) {
        const lead = group.tasks[0]; task.teamId = group.id; task.vehicleIds = deepCopy(lead.vehicleIds); task.workerIds = deepCopy(lead.workerIds);
        const insertAt = Math.max(...group.tasks.map(entry => workingPlan.tasks.indexOf(entry))) + 1; workingPlan.tasks.splice(insertAt, 0, task);
      } else workingPlan.tasks.push(task);
    } else workingPlan.tasks.push(task);
    workingPlan.workItems = workingPlan.workItems.filter(entry => entry.id !== item.id);
    workingPlan.deletedWorkItemIds = [...new Set([...(workingPlan.deletedWorkItemIds || []), item.id])];
    activeTaskId = task.id; collapsedTaskIds.delete(task.id); markDirty("A munka kiosztva • mentés szükséges");
    renderWorkItems(); renderTasks(); renderWeek(); renderMonth(); closeWorkAssignment(); toast("A munka bekerült a napi feladatok közé.");
  });

  $("#taskList").addEventListener("click", event => {
    if (captureTaskEditorState()) markDirty("A beírt mezők rögzítve • mentés szükséges");
    const teamRemove = event.target.closest("[data-remove-team]");
    if (teamRemove) {
      const group = tasksByTeam().find(item => item.id === teamRemove.dataset.removeTeam); if (!group) return;
      const label = taskPeopleAndVehicle(group.tasks[0]).vehicles.join(" + ") || "autó nélküli csapat";
      if (!confirm(`Biztosan törlöd a(z) ${label} csapatot és a hozzá tartozó ${group.tasks.length} napi tételt?`)) return;
      const removedIds = new Set(group.tasks.map(task => task.id));
      workingPlan.tasks = workingPlan.tasks.filter(task => !removedIds.has(task.id));
      activeTaskId = workingPlan.tasks[0]?.id || null;
      markDirty("Az autó / csapat törölve • szinkronizálás folyamatban");
      if (!planHasContent(workingPlan)) syncDeletedDates([workingPlan.date]);
      renderTasks(); renderWeek(); renderMonth();
      toast("Az autó / csapat törölve.");
      return;
    }
    const teamAdd = event.target.closest("[data-add-team-customer]");
    if (teamAdd) {
      if (teamAdd.disabled) return;
      teamAdd.disabled = true;
      const group = tasksByTeam().find(item => item.id === teamAdd.dataset.addTeamCustomer); if (!group) return;
      const task = blankTask(); const representative = group.tasks[0]; task.teamId = group.id; task.vehicleIds = deepCopy(representative.vehicleIds); task.workerIds = deepCopy(representative.workerIds); task.workLogRequired = true;
      const insertAt = Math.max(...group.tasks.map(item => workingPlan.tasks.indexOf(item))) + 1; workingPlan.tasks.splice(insertAt, 0, task);
      activeTaskId = task.id; collapsedTaskIds.delete(task.id); markDirty("Új napi tétel hozzáadva • mentés szükséges"); renderTasks();
      $("#taskList").querySelector(`[data-task-id="${CSS.escape(task.id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }); return;
    }
    const card = event.target.closest(".task-card"); if (!card) return;
    const task = findTaskFromElement(card); const index = workingPlan.tasks.indexOf(task); const clientIndex = clientIndexInTeam(task);
    setActiveTask(card, task);
    if (event.target.closest(".edit-task")) {
      if (collapsedTaskIds.has(task.id)) collapsedTaskIds.delete(task.id); else collapsedTaskIds.add(task.id);
      activeTaskId = task.id; renderTasks();
      const refreshedCard = $("#taskList").querySelector(`[data-task-id="${CSS.escape(task.id)}"]`);
      refreshedCard?.scrollIntoView({ behavior: "smooth", block: "start" }); return;
    }
    const infoButton = event.target.closest("[data-job-info]");
    if (infoButton) {
      const job = taskJobs(task).find(item => item.id === infoButton.dataset.jobInfo); if (!job) return;
      $("#jobInfoTitle").textContent = job.name;
      $("#jobInfoContent").innerHTML = job.steps.length ? `<ol class="job-info-steps">${job.steps.map(step => `<li>${escapeHTML(step)}</li>`).join("")}</ol>` : `<p>Ehhez a feladathoz még nincs külön kivitelezési tudnivaló. A Feladatleírások résznél hozzáadhatod.</p>`;
      $("#jobInfoDialog").showModal(); return;
    }
    const removeJob = event.target.closest("[data-remove-job]");
    if (removeJob) {
      task.jobs = taskJobs(task).filter(job => job.id !== removeJob.dataset.removeJob);
      markDirty("Feladat eltávolítva • mentés szükséges"); renderTasks(); return;
    }
    const templateChoice = event.target.closest("[data-template-choice]");
    if (templateChoice) {
      const template = byId(data.templates, templateChoice.dataset.templateChoice);
      if (template) addTemplateJob(task, template);
      return;
    }
    const chip = event.target.closest(".choice-chip");
    if (chip?.dataset.group) {
      const target = chip.dataset.group === "worker" ? task.workerIds : chip.dataset.group === "vehicle" ? task.vehicleIds : task.toolIds;
      toggleInList(target, chip.dataset.id);
      if (chip.dataset.group === "tool") { if (target.includes(chip.dataset.id)) task.toolQuantities[chip.dataset.id] ||= "1"; else delete task.toolQuantities[chip.dataset.id]; }
      if (["worker", "vehicle"].includes(chip.dataset.group)) workingPlan.tasks.filter(item => item.teamId === task.teamId).forEach(item => { item[chip.dataset.group === "worker" ? "workerIds" : "vehicleIds"] = deepCopy(target); });
      chip.setAttribute("aria-pressed", String(target.includes(chip.dataset.id))); updateTaskSummary(card, task); if (chip.dataset.group === "vehicle") applyTaskVehicleTheme(card, task); if (chip.dataset.group === "tool") renderToolQuantities(card.querySelector(".tool-quantities"), task); markDirty(); renderTasks(); return;
    }
    if (chip?.dataset.templateId) { const template = byId(data.templates, chip.dataset.templateId); if (template) toggleTemplate(task, template); return; }
    if (chip?.dataset.materialId) {
      const material = byId(data.materials, chip.dataset.materialId); if (!material) return;
      const selectedIndex = task.materials.findIndex(item => item.materialId === material.id || searchKey(item.name) === searchKey(material.name));
      if (selectedIndex >= 0) task.materials.splice(selectedIndex, 1); else task.materials.push({ materialId: material.id, source: material.source || "", name: material.name, quantity: "", unit: material.unit || "" });
      markDirty(); renderTasks(); return;
    }
    const customerChoice = event.target.closest("[data-customer-choice]");
    if (customerChoice) {
      const customer = byId(customerDirectory, customerChoice.dataset.customerChoice); if (!customer) return;
      task.customerId = customer.customerId; task.locationId = customer.locationId; task.customerName = customer.name; task.address = customer.address || "";
      card.querySelector(".customer-input").value = task.customerName; card.querySelector(".address-input").value = task.address; card.querySelector(".customer-suggestions").hidden = true;
      updateTaskSummary(card, task); markDirty(); return;
    }
    if (event.target.closest(".customer-dropdown")) { if (!customerDirectory.length) openCustomerAuth(); else showCustomerSuggestions(card, "", true); return; }
    if (event.target.closest(".add-customer")) { if (window.NapiCustomerDirectory?.hasSession?.()) syncCustomerDirectory({ notify: true }); else openCustomerAuth(); return; }
    if (event.target.closest(".job-template-dropdown")) {
      if (card.querySelector(".job-template-suggestions").hidden) showTemplateSuggestions(card, "", true);
      else closeTemplateSuggestions();
      return;
    }
    if (event.target.closest(".add-custom-job")) { addCustomJob(task); return; }
    if (event.target.closest(".add-material")) { task.materials.push({ materialId: null, source: "", name: "", quantity: "", unit: "" }); markDirty(); renderTasks(); return; }
    const materialRow = event.target.closest(".material-row");
    if (event.target.closest(".remove-material") && materialRow) { task.materials.splice(Number(materialRow.dataset.materialIndex), 1); markDirty(); renderTasks(); return; }
    if (event.target.closest(".duplicate-task")) { const duplicate = deepCopy(task); duplicate.id = uid(); workingPlan.tasks.splice(index + 1, 0, duplicate); markDirty(); renderTasks(); return; }
    if (event.target.closest(".remove-task")) { if (confirm("Eltávolítod ezt a napi tételt a tervből?")) { workingPlan.tasks.splice(index, 1); activeTaskId = workingPlan.tasks[Math.min(index, workingPlan.tasks.length - 1)]?.id || null; markDirty("A napi tétel törölve • szinkronizálás folyamatban"); if (!planHasContent(workingPlan)) syncDeletedDates([workingPlan.date]); renderTasks(); renderWeek(); renderMonth(); toast("A napi tétel törölve."); } return; }
    const groupTasks = workingPlan.tasks.filter(item => item.teamId === task.teamId);
    if (event.target.closest(".move-up") && clientIndex > 0) { const other = workingPlan.tasks.indexOf(groupTasks[clientIndex - 1]); [workingPlan.tasks[other], workingPlan.tasks[index]] = [workingPlan.tasks[index], workingPlan.tasks[other]]; markDirty(); renderTasks(); return; }
    if (event.target.closest(".move-down") && clientIndex < groupTasks.length - 1) { const other = workingPlan.tasks.indexOf(groupTasks[clientIndex + 1]); [workingPlan.tasks[other], workingPlan.tasks[index]] = [workingPlan.tasks[index], workingPlan.tasks[other]]; markDirty(); renderTasks(); }
  });
  $("#taskList").addEventListener("input", event => {
    const card = event.target.closest(".task-card"); if (!card) return; const task = findTaskFromElement(card); if (!task) return;
    if (event.target.matches(".customer-input")) { task.customerId = null; task.locationId = null; task.customerName = event.target.value; showCustomerSuggestions(card, event.target.value); }
    else if (event.target.matches(".job-template-search")) { showTemplateSuggestions(card, event.target.value); return; }
    else if (event.target.matches(".address-input")) task.address = event.target.value;
    else if (event.target.matches(".start-time-input")) task.startTime = event.target.value;
    else if (event.target.matches(".tool-quantity-input")) task.toolQuantities[event.target.dataset.toolId] = event.target.value;
    else if (event.target.matches(".work-intensity")) { task.workIntensity = validRating(event.target.value); updateRatingDescriptions(card, task); }
    else if (event.target.matches(".work-quality")) { task.workQuality = validRating(event.target.value); updateRatingDescriptions(card, task); }
    else if (event.target.matches(".extra-tools-input")) task.extraTools = event.target.value;
    else if (event.target.matches(".job-name-input")) { const job = taskJobs(task).find(item => item.id === event.target.dataset.jobId); if (job) job.name = event.target.value; }
    else if (event.target.matches(".job-note-input")) { const job = taskJobs(task).find(item => item.id === event.target.dataset.jobId); if (job) job.note = event.target.value; }
    else if (event.target.matches(".notes-input")) task.notes = event.target.value;
    else if (event.target.closest(".material-row")) {
      const row = event.target.closest(".material-row"); const material = task.materials[Number(row.dataset.materialIndex)];
      if (event.target.matches(".material-source")) material.source = event.target.value;
      if (event.target.matches(".material-name")) material.name = event.target.value;
      if (event.target.matches(".material-quantity")) material.quantity = event.target.value;
      if (event.target.matches(".material-unit")) material.unit = event.target.value;
    }
    updateTaskSummary(card, task, clientNumberForVehicle(task) - 1); markDirty();
  });
  $("#taskList").addEventListener("change", event => {
    if (captureTaskEditorState()) markDirty("A beírt mezők rögzítve • mentés szükséges");
    const card = event.target.closest(".task-card"); if (!card) return; const task = findTaskFromElement(card); if (!task) return;
    if (event.target.matches(".task-entry-type")) { task.entryType = event.target.value === "todo" ? "todo" : "customer"; markDirty("A napi tétel típusa módosítva • mentés szükséges"); renderTasks(); return; }
    if (event.target.matches(".worklog-required")) { task.workLogRequired = event.target.checked; markDirty(); }
  });
  $("#taskList").addEventListener("focusin", event => {
    const card = event.target.closest(".task-card");
    if (card) setActiveTask(card, findTaskFromElement(card));
    if (event.target.matches(".job-template-search")) { if (searchKey(event.target.value).length >= 2) showTemplateSuggestions(card, event.target.value); return; }
    if (!event.target.matches(".customer-input")) return;
    if (searchKey(event.target.value).length >= 2) showCustomerSuggestions(card, event.target.value);
    syncCustomerDirectory().then(synced => { if (synced && card?.isConnected) showCustomerSuggestions(card, event.target.value); });
  });
  // Minden kattintásos művelet előtt, még az állapotmódosító kezelők futása
  // és az esetleges újrarajzolás előtt rögzítjük a késleltetett mezőértékeket.
  document.addEventListener("click", () => {
    if (captureTaskEditorState()) markDirty("A beírt mezők rögzítve • mentés szükséges");
  }, true);
  $("#taskList").addEventListener("wheel", event => { if (event.target.closest(".start-time-input")) event.preventDefault(); }, { passive: false });
  document.addEventListener("click", event => { if (!event.target.closest(".customer-picker")) document.querySelectorAll(".customer-suggestions").forEach(box => box.hidden = true); });
  document.addEventListener("click", event => { if (!event.target.closest(".job-template-picker")) closeTemplateSuggestions(); });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && event.target.closest(".job-template-picker")) closeTemplateSuggestions();
  });

  function addTask(event) {
    event?.preventDefault();
    event?.stopPropagation();
    const button = event?.currentTarget;
    if (button?.disabled) return;
    if (button) button.disabled = true;
    if (captureTaskEditorState()) markDirty("A beírt mezők rögzítve • mentés szükséges");
    $("#dayView").open = true;
    const task = blankTask();
    task.workLogRequired = true;
    workingPlan.tasks.push(task);
    activeTaskId = task.id;
    collapsedTaskIds.delete(task.id);
    markDirty("Új napi feladat • mentés szükséges");
    renderTasks();
    $("#dayViewButton").classList.add("active");
    $("#dayViewButton").setAttribute("aria-pressed", "true");
    $("#weekViewButton").classList.remove("active");
    $("#weekViewButton").setAttribute("aria-pressed", "false");
    $("#monthViewButton").classList.remove("active");
    $("#monthViewButton").setAttribute("aria-pressed", "false");
    requestAnimationFrame(() => {
      $("#taskList").querySelector(`[data-task-id="${CSS.escape(task.id)}"]`)?.scrollIntoView({ behavior: "auto", block: "start" });
    });
    if (button) button.disabled = false;
  }
  $("#addTaskButton").addEventListener("click", addTask);
  $("#addTaskBottomButton").addEventListener("click", addTask);
  $("#connectSyncButton").addEventListener("click", openCustomerAuth);
  const sessionButton = $("#sessionButton");
  if (sessionButton) sessionButton.addEventListener("click", async event => {
      const button = event.currentTarget;
      if (!window.NapiCustomerDirectory?.hasSession?.()) { openCustomerAuth(); return; }
      button.disabled = true; button.textContent = "Kilépés…";
      try {
        await window.NapiCustomerDirectory.signOut();
        customerDirectory = [];
        customerDirectoryLastSync = null;
        customerDirectoryState = "disconnected";
        updateCustomerDirectoryButtons();
        toast("Kiléptél ezen az eszközön. Az új PIN-nel újra beléphetsz.");
      } finally { button.disabled = false; }
    });
  $("#customerAuthForm").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget; const button = form.querySelector("button[value='default']");
    const pin = form.elements.pin.value;
    button.disabled = true; $("#customerAuthMessage").textContent = "Csatlakozás…";
    try {
      await window.NapiCustomerDirectory.signIn(pin, form.elements.account?.value || "tamas");
      if (!(await syncCustomerDirectory())) throw new Error("A belépés sikerült, de az ügyféllista nem tölthető be.");
      await pullSharedData({ initial: true });
      form.elements.pin.value = ""; $("#customerAuthDialog").close(); updateCustomerDirectoryButtons(); toast("A közös adatok szinkronizálása bekapcsolva ezen az eszközön.");
    } catch (error) { $("#customerAuthMessage").textContent = readableError(error); }
    finally { button.disabled = false; }
  });
  $("#customerAuthDialog").addEventListener("click", event => { if (event.target.closest("[data-close-customer-auth]")) $("#customerAuthDialog").close(); });
  $("#customerForm").addEventListener("submit", event => {
    event.preventDefault(); const form = new FormData(event.currentTarget); const name = String(form.get("name") || "").trim(); const address = String(form.get("address") || "").trim();
    if (!name || !address) return;
    const duplicate = data.customers.find(customer => searchKey(customer.name) === searchKey(name) && searchKey(customer.address) === searchKey(address));
    const customer = duplicate || { id: uid(), name, address, active: true, order: data.customers.length };
    if (!duplicate) { data.customers.push(customer); markConfigDirty([{ collection: "customers", id: customer.id, value: deepCopy(customer) }]); }
    const task = workingPlan.tasks.find(item => item.id === pendingCustomerTaskId);
    if (task) { task.customerId = customer.id; task.customerName = customer.name; task.address = customer.address; }
    markDirty("Ügyfél hozzáadva • mentés szükséges"); renderTasks(); $("#customerDialog").close();
  });

  function copyPlanFrom(date) {
    const source = data.plans.find(plan => plan.date === date);
    if (!source) { toast("Ehhez a dátumhoz nincs elmentett napi terv.", true); return; }
    workingPlan = deepCopy(source); workingPlan.id = uid(); workingPlan.date = $("#planDate").value;
    workingPlan.workItems = [];
    workingPlan.tasks.forEach(task => task.id = uid()); markDirty("Korábbi terv másolva • mentés szükséges"); renderWorkItems(); renderTasks(); toast("A terv átmásolva az új dátumra.");
  }
  $("#copyYesterdayButton").addEventListener("click", () => copyPlanFrom(dateOffset(workingPlan.date, -1)));
  function earlierPlans() {
    return data.plans.filter(plan => plan.date < workingPlan.date && planHasTasks(plan)).sort((a, b) => b.date.localeCompare(a.date));
  }
  function earlierPlanDetails(plan) {
    return tasksByTeam(plan).map(group => {
      const lead = group.tasks[0];
      const vehicles = (lead.vehicleIds || []).map(id => byId(data.vehicles, id)?.name).filter(Boolean).join(" + ") || "Autó nélkül";
      const customers = group.tasks.map(task => `${clientNumberForVehicle(task, plan)}. ${taskEntryLabel(task)}: ${taskDisplayName(task)}`).join(", ");
      return `${vehicles}: ${customers}`;
    }).join(" • ");
  }
  function renderEarlierPlans(syncError = "") {
    const plans = earlierPlans();
    const warning = syncError ? `<p class="history-message error">${escapeHTML(syncError)}</p>` : "";
    if (plans.length) {
      $("#historyList").innerHTML = `${warning}<p class="history-message">Válaszd ki, melyik elmentett tervet szeretnéd átmásolni erre a napra.</p>${plans.map(plan => {
        const teamCount = tasksByTeam(plan).length;
        return `<button class="history-item" type="button" data-copy-date="${escapeHTML(plan.date)}"><span class="history-copy-info"><b>${escapeHTML(formatDate(plan.date, { year: "numeric", month: "long", day: "numeric", weekday: "long" }))}</b><span>${plan.tasks.length} napi tétel · ${teamCount} autó / csapat</span><small>${escapeHTML(earlierPlanDetails(plan))}</small></span><strong>Ezt másolom →</strong></button>`;
      }).join("")}`;
      return;
    }
    const connected = Boolean(window.NapiCustomerDirectory?.hasSession?.());
    $("#historyList").innerHTML = `${warning}<p class="history-message">A kiválasztott nap előtt nincs másolható, elmentett napi terv.</p>${connected ? "" : `<button class="btn btn-outline-green" type="button" data-history-connect>Csatlakoztatás a közös tervekhez</button>`}`;
  }
  $("#copyEarlierButton").addEventListener("click", async () => {
    const button = $("#copyEarlierButton");
    $("#historyList").innerHTML = `<p class="history-message">Korábbi tervek betöltése…</p>`;
    if (!$("#historyDialog").open) $("#historyDialog").showModal();
    button.disabled = true;
    try {
      if (navigator.onLine && window.NapiCustomerDirectory?.hasSession?.()) {
        await waitForCurrentCloudSync();
        await pullSharedData({ throwOnError: true });
      }
      renderEarlierPlans();
    } catch (error) {
      renderEarlierPlans(`A közös tervek frissítése nem sikerült: ${readableError(error)}`);
    } finally {
      button.disabled = false;
    }
  });
  $("#historyList").addEventListener("click", event => {
    if (event.target.closest("[data-history-connect]")) { $("#historyDialog").close(); openCustomerAuth(); return; }
    const item = event.target.closest("[data-copy-date]");
    if (item) { copyPlanFrom(item.dataset.copyDate); $("#historyDialog").close(); }
  });

  function renderWeek() {
    const start = startOfWeek(weekAnchor); const days = Array.from({ length: 7 }, (_, index) => dateOffset(start, index));
    $("#weekRange").textContent = `${formatDate(days[0], { year: "numeric", month: "long", day: "numeric" })} – ${formatDate(days[6], { year: "numeric", month: "long", day: "numeric" })}`;
    $("#weekGrid").innerHTML = days.map(date => {
      const savedPlan = data.plans.find(item => item.date === date);
      const plan = planHasContent(savedPlan) ? savedPlan : null;
      const tasks = plan?.tasks || [];
      const workItems = plan?.workItems || [];
      const workHTML = workItems.map(item => {
        const type = WORK_ITEM_TYPES[item.type] || WORK_ITEM_TYPES.work;
        return `<div class="week-work-item" style="--work-type-color:${type.color}"><button class="week-work-open" type="button" data-edit-work-date="${date}" data-edit-work-id="${escapeHTML(item.id)}"><strong>${escapeHTML(type.label)}: ${escapeHTML(item.customerName || "Nincs megadva")}</strong><small>${escapeHTML(window.NapiDomain.appointmentLabel(item, date))}${item.appointmentTime ? " · " : ""}${escapeHTML(item.address || "Nincs megadott cím")}${item.note ? ` · ${escapeHTML(item.note)}` : ""}</small></button><div class="week-work-actions">${item.type === "work" ? `<button class="week-work-assign" type="button" data-assign-work-date="${date}" data-assign-work-id="${escapeHTML(item.id)}">Kiosztás</button>` : ""}<button class="week-work-delete" type="button" data-delete-work-date="${date}" data-delete-work-id="${escapeHTML(item.id)}">Törlés</button></div></div>`;
      }).join("");
      const taskHTML = tasks.length ? tasksByTeam(plan).map(group => {
        const lead = group.tasks[0];
        const workers = (lead.workerIds || []).map(id => byId(data.workers, id)?.name).filter(Boolean).join(", ");
        const vehicles = (lead.vehicleIds || []).map(id => byId(data.vehicles, id)?.name).filter(Boolean).join(" + ");
        const clients = group.tasks.map(task => `<span><strong>${clientNumberForVehicle(task, plan)}. ${escapeHTML(taskEntryLabel(task))}: ${escapeHTML(taskDisplayName(task))}</strong>${task.startTime ? `<small>${escapeHTML(task.startTime)}</small>` : ""}${task.address ? `<em>${escapeHTML(task.address)}</em>` : ""}</span>`).join("");
        return `<div class="week-task"><b>${escapeHTML(vehicles || "Autó nélkül")}</b><small class="week-workers">Dolgozók: ${escapeHTML(workers || "nincs kiválasztva")}</small>${clients}</div>`;
      }).join("") : "";
      const dayContent = workHTML || taskHTML ? `${workHTML}${taskHTML}` : `<p class="week-empty">Nincs elmentett feladat.</p>`;
      const holiday = hungarianHoliday(date);
      return `<article class="week-day${date === isoToday() ? " today" : ""}${holiday ? " holiday" : ""}${workItems.length ? " has-work-items" : ""}"><header><div><p class="week-day-name">${escapeHTML(formatDate(date, { weekday: "long" }))}</p><p class="week-day-date">${escapeHTML(formatDate(date, { month: "short", day: "numeric" }))}</p></div>${holiday ? `<span class="holiday-label">${escapeHTML(holiday)}</span>` : ""}</header><div class="week-day-tasks">${dayContent}</div><div class="week-day-actions"><button class="week-open" type="button" data-open-date="${date}">${plan ? "Nap megnyitása" : "Terv készítése"}</button>${plan ? `<button class="week-delete" type="button" data-delete-date="${date}">Teljes nap törlése</button>` : ""}</div></article>`;
    }).join("");
  }
  async function deleteDay(date) {
    if (!confirm(`Biztosan törlöd a(z) ${formatDate(date)} napi feladatait? Az előjegyzések és emlékeztetőik megmaradnak. Előtte mentsd le PDF-ként, ha meg szeretnéd őrizni a tervet.`)) return false;
    const previous = workingPlan.date === date ? workingPlan : data.plans.find(plan => plan.date === date);
    const retained = previous ? window.NapiDomain.clearDailyTasks(deepCopy(previous)) : null;
    data.plans = data.plans.filter(plan => plan.date !== date);
    if (retained?.workItems?.length) data.plans.push(retained);
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(LOCAL_DATA_KEY, JSON.stringify(data));
    try {
      const recovery = JSON.parse(localStorage.getItem(RECOVERY_KEY));
      if (recovery?.workingPlan?.date === date) localStorage.removeItem(RECOVERY_KEY);
      else if (recovery?.data?.plans) {
        recovery.data.plans = recovery.data.plans.filter(plan => plan.date !== date);
        if (retained?.workItems?.length) recovery.data.plans.push(retained);
        recovery.data.updatedAt = data.updatedAt;
        localStorage.setItem(RECOVERY_KEY, JSON.stringify(recovery));
      }
    } catch (_) { localStorage.removeItem(RECOVERY_KEY); }
    if (workingPlan.date === date) { localStorage.removeItem(RECOVERY_KEY); dirty = false; loadPlan(date, { preserveCalendarPosition: true }); }
    const syncPromise = syncDeletedDates([date]);
    renderWeek(); renderMonth(); toast("A napi feladatok törölve, az előjegyzések megmaradnak • szinkronizálás folyamatban.");
    const synced = await syncPromise;
    if (synced) toast("A napi feladatok minden eszközről törölve. Az előjegyzések megmaradtak.");
    else {
      toast("A nap helyben törölve, de a közös törlés még nem sikerült. Ellenőrizd az internetet és a közös adatok csatlakoztatását.", true);
      queueCloudSync(2000);
    }
    return true;
  }
  function renderMonth() {
    const first = `${monthAnchor}-01`;
    const firstDate = dateFromISO(first);
    const mondayOffset = (firstDate.getDay() + 6) % 7;
    const gridStart = dateOffset(first, -mondayOffset);
    const days = Array.from({ length: 42 }, (_, index) => dateOffset(gridStart, index));
    $("#monthTitle").textContent = new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "long" }).format(firstDate);
    $("#monthGrid").innerHTML = days.map(date => {
      const savedPlan = data.plans.find(item => item.date === date);
      const plan = planHasContent(savedPlan) ? savedPlan : null;
      const holiday = hungarianHoliday(date);
      const clients = plan?.tasks.length || 0;
      const workItems = plan?.workItems || [];
      const details = plan ? tasksByTeam(plan).map(group => {
        const lead = group.tasks[0];
        const vehicle = (lead.vehicleIds || []).map(id => byId(data.vehicles, id)?.name).filter(Boolean).join(" + ") || "Autó nélkül";
        const customers = group.tasks.map(task => `${taskEntryLabel(task)}: ${taskDisplayName(task)}`).join(", ");
        return `${vehicle}: ${customers}`;
      }).join(" • ") : "";
      const workDetails = workItems.map(item => `${WORK_ITEM_TYPES[item.type]?.label || "Munka"}: ${item.customerName || "Nincs megadva"}${item.appointmentTime ? ` – ${window.NapiDomain.appointmentLabel(item, date)}` : ""}`).join(" • ");
      const classes = `month-day${date.slice(0, 7) !== monthAnchor ? " outside" : ""}${date === isoToday() ? " today" : ""}${holiday ? " holiday" : ""}${workItems.length ? " has-work-items" : ""}`;
      return `<article class="${classes}"><button class="month-day-open" type="button" data-month-date="${date}" aria-label="${escapeHTML(formatDate(date))}${clients ? `, ${clients} napi tétel` : ""}${workItems.length ? `, ${workItems.length} előjegyzés` : ""}"><span class="month-day-number">${Number(date.slice(8, 10))}</span>${holiday ? `<strong>${escapeHTML(holiday)}</strong>` : ""}${workItems.length ? `<small class="month-work-count">${escapeHTML(workDetails)}</small>` : ""}${clients ? `<small>${escapeHTML(details)}</small>` : ""}</button>${plan ? `<button class="month-day-delete" type="button" data-month-delete="${date}" aria-label="${escapeHTML(formatDate(date))} teljes napi tervének törlése">Törlés</button>` : ""}</article>`;
    }).join("");
  }
  function switchView(view) {
    const weekly = view === "week"; const monthly = view === "month"; const daily = view === "day";
    setDockOpen(false);
    const searching = view === "search";
    document.body.classList.toggle("search-view", searching);
    $("#searchView").hidden = !searching;
    $("#searchViewButton").classList.toggle("active", searching);
    $("#searchViewButton").setAttribute("aria-pressed", String(searching));
    $("#dayViewButton").classList.toggle("active", daily); $("#dayViewButton").setAttribute("aria-pressed", String(daily));
    $("#weekViewButton").classList.toggle("active", weekly); $("#weekViewButton").setAttribute("aria-pressed", String(weekly));
    $("#monthViewButton").classList.toggle("active", monthly); $("#monthViewButton").setAttribute("aria-pressed", String(monthly));
    if (searching) { renderPlanSearch(); $("#planSearchQuery").focus(); }
    else if (weekly) { if (dirty) upsertWorkingPlan(); $("#weekView").open = true; renderWeek(); $("#weekView").scrollIntoView({ behavior: "smooth", block: "start" }); }
    else if (monthly) { if (dirty) upsertWorkingPlan(); $("#monthView").open = true; renderMonth(); $("#monthView").scrollIntoView({ behavior: "smooth", block: "start" }); }
    else { $("#dayView").open = true; $("#dayView").scrollIntoView({ behavior: "smooth", block: "start" }); }
  }
  $("#dayViewButton").addEventListener("click", () => switchView("day")); $("#weekViewButton").addEventListener("click", () => switchView("week")); $("#monthViewButton").addEventListener("click", () => switchView("month"));
  $("#searchViewButton").addEventListener("click", () => switchView("search"));
  function renderPlanSearch() {
    const query = $("#planSearchQuery").value;
    const groups = window.NapiDomain.searchDailyPlans(data.plans, query);
    const count = groups.reduce((sum,group) => sum + group.tasks.length, 0);
    $("#planSearchStatus").textContent = searchKey(query).length < 2
      ? "Írj be legalább 2 karaktert az ügyfélnévből vagy a címből."
      : count ? `${count} napi tétel, ${groups.length} nap.` : "Nincs találat erre az ügyfélnévre vagy címre a betöltött napi tervekben.";
    $("#planSearchResults").innerHTML = groups.map(group => `<section class="plan-search-day"><h3>${escapeHTML(formatDate(group.date))}</h3>${group.tasks.map(task => {
      const {workers,vehicles} = taskPeopleAndVehicle(task);
      const jobs = taskJobs(task).map(job => `<li>${job.name ? `<strong>${escapeHTML(job.name)}</strong>` : ""}${job.note ? `<p>${escapeHTML(job.note)}</p>` : ""}${job.steps?.length ? `<ul>${job.steps.map(step => `<li>${escapeHTML(step)}</li>`).join("")}</ul>` : ""}</li>`).join("");
      return `<article class="plan-search-item"><h4>${escapeHTML(task.customerName || "Nincs megadott ügyfélnév")}</h4>${task.address ? `<p>${escapeHTML(task.address)}</p>` : ""}${task.startTime ? `<p>Kezdés: ${escapeHTML(task.startTime)}</p>` : ""}${vehicles.length || workers.length ? `<p>${escapeHTML([vehicles.join(" + "), workers.join(", ")].filter(Boolean).join(" · "))}</p>` : ""}${jobs ? `<ul>${jobs}</ul>` : ""}${task.notes ? `<p>${escapeHTML(task.notes)}</p>` : ""}</article>`;
    }).join("")}<button class="btn btn-outline-green" type="button" data-search-open-date="${escapeHTML(group.date)}">Napi terv megnyitása</button></section>`).join("");
  }
  function showPlanSearchSuggestions() {
    const box = $("#planSearchSuggestions"); const seen = new Set(); const suggestions = [];
    for (const group of window.NapiDomain.searchDailyPlans(data.plans, $("#planSearchQuery").value)) {
      for (const task of group.tasks) {
        const query = [task.customerName, task.address].filter(Boolean).join(" "); const key = searchKey(query);
        if (seen.has(key)) continue;
        seen.add(key); suggestions.push({ query, name: task.customerName, address: task.address });
      }
    }
    box.innerHTML = suggestions.slice(0, 12).map(item => `<button type="button" data-search-query="${escapeHTML(item.query)}"><strong>${escapeHTML(item.name || "Nincs megadott ügyfélnév")}</strong>${item.address ? `<small>${escapeHTML(item.address)}</small>` : ""}</button>`).join("");
    box.hidden = !suggestions.length;
  }
  $("#planSearchQuery").addEventListener("input", () => { renderPlanSearch(); showPlanSearchSuggestions(); });
  $("#planSearchQuery").addEventListener("focus", showPlanSearchSuggestions);
  $("#planSearchQuery").addEventListener("keydown", event => {
    if (event.key === "ArrowDown" && !$("#planSearchSuggestions").hidden) { event.preventDefault(); $("#planSearchSuggestions button")?.focus(); }
  });
  $("#planSearchSuggestions").addEventListener("click", event => {
    const button = event.target.closest("[data-search-query]"); if (!button) return;
    $("#planSearchQuery").value = button.dataset.searchQuery;
    renderPlanSearch(); $("#planSearchQuery").focus(); $("#planSearchSuggestions").hidden = true;
  });
  $("#searchView").addEventListener("keydown", event => { if (event.key === "Escape") $("#planSearchSuggestions").hidden = true; });
  document.addEventListener("click", event => { if (!event.target.closest("#planSearchSuggestions, #planSearchQuery")) $("#planSearchSuggestions").hidden = true; });
  $("#planSearchForm").addEventListener("submit", event => { event.preventDefault(); renderPlanSearch(); $("#planSearchSuggestions").hidden = true; });
  $("#planSearchResults").addEventListener("click", event => {
    const button = event.target.closest("[data-search-open-date]"); if (!button) return;
    loadPlan(button.dataset.searchOpenDate);
    refreshActionPlanOptions(button.dataset.searchOpenDate);
    switchView("day");
  });
  $("#weekGrid").addEventListener("click", async event => {
    const deleteWork = event.target.closest("[data-delete-work-id]");
    if (deleteWork) {
      deleteWorkItem(deleteWork.dataset.deleteWorkDate, deleteWork.dataset.deleteWorkId);
      return;
    }
    const editWork = event.target.closest("[data-edit-work-id]");
    if (editWork) {
      const plan = data.plans.find(item => item.date === editWork.dataset.editWorkDate);
      const item = plan?.workItems?.find(entry => entry.id === editWork.dataset.editWorkId);
      if (item) openWorkItemDialog(item, plan.date);
      return;
    }
    const assignWork = event.target.closest("[data-assign-work-id]");
    if (assignWork) {
      loadPlan(assignWork.dataset.assignWorkDate, { preserveCalendarPosition: true });
      const item = workingPlan.workItems.find(entry => entry.id === assignWork.dataset.assignWorkId);
      if (item) { switchView("day"); openWorkAssignment(item); }
      return;
    }
    const deleteButton = event.target.closest("[data-delete-date]");
    if (deleteButton) {
      const date = deleteButton.dataset.deleteDate;
      await deleteDay(date); return;
    }
    const button = event.target.closest("[data-open-date]"); if (!button) return; loadPlan(button.dataset.openDate); refreshActionPlanOptions(button.dataset.openDate); switchView("day");
  });
  $("#weekView").addEventListener("toggle", () => { if ($("#weekView").open) renderWeek(); });
  $("#previousWeekButton").addEventListener("click", () => { setWeekAnchor(dateOffset(weekAnchor, -7)); renderWeek(); });
  $("#nextWeekButton").addEventListener("click", () => { setWeekAnchor(dateOffset(weekAnchor, 7)); renderWeek(); });
  $("#currentWeekButton").addEventListener("click", () => { setWeekAnchor(isoToday()); renderWeek(); });
  $("#monthView").addEventListener("toggle", () => { if ($("#monthView").open) renderMonth(); });
  $("#previousMonthButton").addEventListener("click", () => { setMonthAnchor(monthOffset(monthAnchor, -1)); renderMonth(); });
  $("#nextMonthButton").addEventListener("click", () => { setMonthAnchor(monthOffset(monthAnchor, 1)); renderMonth(); });
  $("#currentMonthButton").addEventListener("click", () => { setMonthAnchor(isoToday().slice(0, 7)); renderMonth(); });
  $("#monthGrid").addEventListener("click", async event => {
    const deleteButton = event.target.closest("[data-month-delete]");
    if (deleteButton) { await deleteDay(deleteButton.dataset.monthDelete); return; }
    const day = event.target.closest("[data-month-date]"); if (!day) return; loadPlan(day.dataset.monthDate); refreshActionPlanOptions(day.dataset.monthDate); switchView("day");
  });

  function jobDescriptions(task) {
    const seen = new Set();
    return taskJobs(task).map(job => {
      const steps = (job.steps || []).map(cleanStep).filter(step => {
        const key = searchKey(step); if (!key || seen.has(key)) return false; seen.add(key); return true;
      });
      return { name: job.name, note: String(job.note || "").trim(), steps };
    }).filter(job => String(job.name || "").trim() || job.note || job.steps.length);
  }

  function refreshActionPlanOptions(preferredDate = $("#actionPlanDate")?.value) {
    if ($("#searchView")?.hidden === false) renderPlanSearch();
    const input = $("#actionPlanDate"); if (!input) return;
    input.value = preferredDate || isoToday();
  }
  function selectedActionPlan() {
    refreshActionPlanOptions();
    const date = $("#actionPlanDate").value;
    const plan = window.NapiDomain.actionPlanForDate(data.plans, workingPlan, date);
    if (!window.NapiDomain.planHasPrintableContent(plan)) throw new Error(`${formatDate(date)} napjára nincs feladat vagy előjegyzés. Válassz egy kitöltött napot.`);
    return plan;
  }
  function planText(plan = workingPlan) {
    const lines = [`${formatDate(plan.date)} – Napi feladatok`, ""];
    if (plan.meeting) lines.push(`Találkozó: ${plan.meeting}`);
    if (plan.stops) lines.push(`Megálló: ${plan.stops}`);
    if (plan.meeting || plan.stops) lines.push("");
    if (plan.workItems?.length) {
      lines.push("Munkák:");
      plan.workItems.forEach(item => {
        const type = WORK_ITEM_TYPES[item.type]?.label || "Munka";
        lines.push(`- ${type}: ${item.customerName || "nincs megadva"}${item.appointmentTime ? ` – ${window.NapiDomain.appointmentLabel(item, plan.date)}` : ""}${item.address ? ` – ${item.address}` : ""}${item.note ? ` – ${item.note}` : ""}`);
      });
      lines.push("");
    }
    tasksByTeam(plan).forEach(group => {
      const lead = group.tasks[0];
      const workers = (lead.workerIds || []).map(id => byId(data.workers, id)?.name).filter(Boolean).join(", ");
      const vehicles = (lead.vehicleIds || []).map(id => byId(data.vehicles, id)?.name).filter(Boolean).join(" + ");
      lines.push(`${vehicles || "Autó nélkül"} – ${workers || "nincs dolgozó kiválasztva"}`, "");
      group.tasks.forEach(task => {
        const tools = [...task.toolIds.map(id => { const tool = byId(data.tools, id); return tool ? `${tool.name} – ${task.toolQuantities?.[id] || "1"} db` : ""; }).filter(Boolean), ...String(task.extraTools || "").split(",").map(item => item.trim()).filter(Boolean)];
        lines.push(`${clientNumberForVehicle(task, plan)}. ${taskEntryLabel(task)}: ${taskDisplayName(task)}`);
        lines.push(`Cím: ${task.address || "nincs megadva"}${task.startTime ? ` · Kezdés: ${task.startTime}` : ""}`);
        const descriptions = jobDescriptions(task);
        if (descriptions.length) {
          lines.push("Feladatok:");
          descriptions.forEach(item => { lines.push(`- ${item.name}`); if (item.note) lines.push(`  Megjegyzés: ${item.note}`); item.steps.forEach(step => lines.push(`  • ${step}`)); });
        }
        if (tools.length) { lines.push("Szükséges eszközök:"); tools.forEach(item => lines.push(`- ${item}`)); }
        const materials = task.materials.filter(item => item.name);
        if (materials.length) { lines.push("Anyagok:"); materials.forEach(item => lines.push(`- ${item.source ? `${item.source}: ` : ""}${item.name}${item.quantity ? ` – ${item.quantity}${item.unit ? ` ${item.unit}` : ""}` : ""}`)); }
        if (task.notes) lines.push(`Megjegyzés: ${task.notes}`);
        if (task.entryType !== "todo") {
          lines.push("Munkavégzés:");
          lines.push(task.workLogRequired === false ? "Munkanaplót nem kell megírni." : "Munkanaplót megírni.");
          lines.push(INTENSITY_DESCRIPTIONS[validRating(task.workIntensity)]);
          lines.push(QUALITY_DESCRIPTIONS[validRating(task.workQuality)]);
        }
        lines.push("");
      });
    });
    lines.push(FINAL_NOTE);
    if (String(plan.generalNote || "").trim()) lines.push("", String(plan.generalNote).trim());
    return lines.join("\n");
  }
  function printPlanHTML(plan) {
    const departure = plan.meeting || plan.stops ? `<div class="print-departure">${plan.meeting ? `<p><strong>Találkozó:</strong> ${escapeHTML(plan.meeting)}</p>` : ""}${plan.stops ? `<p><strong>Megálló:</strong> ${escapeHTML(plan.stops)}</p>` : ""}</div>` : "";
    const logoUrl = new URL("assets/diszkertek-logo.png", document.baseURI).href;
    const printHeader = `<header class="print-header"><img src="${escapeHTML(logoUrl)}" alt="Díszkertek logó" width="416" height="512"><div><h1>Napi feladatok</h1><div class="print-date">${escapeHTML(formatDate(plan.date))}</div></div></header>`;
    // Az előjegyzések vezetői adatok, nem részei a kiosztott PDF-nek.
    const tasks = tasksByTeam(plan).map((group, groupIndex) => {
      const lead = group.tasks[0];
      const workers = (lead.workerIds || []).map(id => byId(data.workers, id)).filter(Boolean).map(worker => `<span class="print-worker" style="--print-worker-color:${escapeHTML(worker.color)};--print-worker-text:${bestTextColor(worker.color)}">${escapeHTML(worker.name)}</span>`).join("");
      const vehicles = (lead.vehicleIds || []).map(id => byId(data.vehicles, id)?.name).filter(Boolean).join(" + ");
      const printVehicle = (lead.vehicleIds || []).map(id => byId(data.vehicles, id)).find(Boolean);
      const printTheme = printVehicle ? vehicleTheme(printVehicle) : { background: "#edf2eb", border: "#7b8e7e", accent: "#173f2b" };
      const clientBlocks = group.tasks.map((task, clientIndex) => {
        const tools = [...task.toolIds.map(id => { const tool = byId(data.tools, id); return tool ? `${tool.name} - ${task.toolQuantities?.[id] || "1"} db` : ""; }).filter(Boolean), ...String(task.extraTools || "").split(",").map(item => item.trim()).filter(Boolean)];
        const materials = task.materials.filter(item => item.name);
        const jobs = jobDescriptions(task).map(item => `<div class="print-job-description"><h4>${escapeHTML(item.name)}</h4>${item.note ? `<p>${escapeHTML(item.note)}</p>` : ""}${item.steps.length ? `<ul>${item.steps.map(step => `<li>${escapeHTML(step.replaceAll("–", "-"))}</li>`).join("")}</ul>` : ""}</div>`).join("");
        const workLogNotice = task.entryType === "todo" ? "" : task.workLogRequired === false
          ? `<span class="print-worklog-not-required"><span>Munkanaplót nem kell megírni.</span><span class="print-worklog-cross" aria-hidden="true">×</span></span>`
          : `<span class="print-worklog-required"><span>Munkanaplót megírni</span><span class="print-worklog-check" aria-hidden="true">✓</span></span>`;
        const intensityRating = validRating(task.workIntensity);
        const qualityRating = validRating(task.workQuality);
        const expectations = task.entryType === "todo" ? "" : `<section class="print-section wide print-expectations"><h3>Munkavégzés</h3>${workLogNotice}<p class="print-work-expectations"><strong>${intensityRating}</strong> - ${escapeHTML(INTENSITY_DESCRIPTIONS[intensityRating].replaceAll("–", "-"))}<br><strong>${qualityRating}</strong> - ${escapeHTML(QUALITY_DESCRIPTIONS[qualityRating].replaceAll("–", "-"))}</p></section>`;
        return `<section class="print-client-block${clientIndex ? " has-divider" : ""}"><div class="print-client-heading">${clientIndex ? `<div class="print-client-divider">Következő ${taskEntryLabel(task).toLocaleLowerCase("hu-HU")}</div>` : ""}<div class="print-client-row"><section><small>${clientNumberForVehicle(task, plan)}. ${taskEntryLabel(task)}</small><strong>${escapeHTML(taskDisplayName(task))}</strong></section><section><small>Cím${task.startTime ? ` · Kezdés: ${escapeHTML(task.startTime)}` : ""}</small><strong>${escapeHTML(task.address || "Nincs megadva")}</strong></section></div></div><div class="print-grid">${jobs ? `<section class="print-section print-jobs wide"><h3>Feladatok</h3>${jobs}</section>` : ""}${tools.length ? `<section class="print-section"><h3>Szükséges eszközök</h3><ul>${tools.map(item => `<li>${escapeHTML(item)}</li>`).join("")}</ul></section>` : ""}${materials.length ? `<section class="print-section"><h3>Anyagok</h3><ul>${materials.map(item => `<li>${item.source ? `<strong>${escapeHTML(item.source)}:</strong> ` : ""}${escapeHTML(item.name)}${item.quantity ? ` - ${escapeHTML(item.quantity)}${item.unit ? ` ${escapeHTML(item.unit)}` : ""}` : ""}</li>`).join("")}</ul></section>` : ""}${task.notes ? `<section class="print-section wide"><h3>Megjegyzés</h3><p>${escapeHTML(task.notes)}</p></section>` : ""}${expectations}</div></section>`;
      });
      const [firstClient = "", ...remainingClients] = clientBlocks;
      const printTask = `<article class="print-task" style="--print-task-color:${printTheme.background};--print-task-border:${printTheme.border};--print-task-accent:${printTheme.accent}"><div class="print-task-start"><div class="print-task-heading"><h2>${escapeHTML(vehicles || "Autó nélkül")}</h2><div class="print-heading-workers">${workers || `<span>Nincs dolgozó kiválasztva</span>`}</div></div>${firstClient}</div>${remainingClients.join("")}</article>`;
      return `${groupIndex ? `<div class="print-divider">Következő csapat</div>` : ""}${printTask}`;
    }).join("");
    const generalNote = String(plan.generalNote || "").trim();
    return `<section class="print-sheet">${printHeader}${departure}${tasks || `<p>Nincs feladat erre a napra.</p>`}${tasks ? `<div class="print-footer-note">${FINAL_NOTE}</div>` : ""}${generalNote ? `<div class="print-general-note">${escapeHTML(generalNote)}</div>` : ""}</section>`;
  }
  function renderPrintView(plans = activePrintPlans || [workingPlan]) {
    $("#printView").innerHTML = plans.map(printPlanHTML).join("");
  }
  async function waitForPrintLogos(root = $("#printView")) {
    const logos = [...root.querySelectorAll(".print-header img")];
    await Promise.all(logos.map(async logo => {
      try { if (logo.decode) await logo.decode(); else if (!logo.complete) await new Promise(resolve => { logo.addEventListener("load", resolve, { once: true }); logo.addEventListener("error", resolve, { once: true }); }); } catch (_) { /* A böngésző a gyorsítótárból is nyomtathat. */ }
    }));
  }
  async function openPrintPreview(plans, title) {
    activePrintPlans = plans;
    previousDocumentTitle = document.title;
    document.title = title;
    renderPrintView(plans);
    await waitForPrintLogos();
    window.print();
  }
  function printableCssText(exportId) {
    const rules = [];
    [...document.styleSheets].forEach(sheet => {
      let cssRules;
      try { cssRules = [...sheet.cssRules]; } catch (_) { return; }
      cssRules.forEach(rule => {
        if (rule.media?.mediaText?.split(",").some(media => media.trim() === "print")) {
          rules.push(...[...rule.cssRules].filter(nestedRule => nestedRule.selectorText).map(nestedRule => {
            const selectors = nestedRule.selectorText.split(",").flatMap(selector => [`#${exportId}:is(${selector.trim()})`, `#${exportId} ${selector.trim()}`]);
            return `${selectors.join(",")} { ${nestedRule.style.cssText} }`;
          }));
        }
      });
    });
    return rules.join("\n");
  }
  async function createPlansPdfFile(plans, filename, onRendered) {
    const scrollPosition = { x: window.scrollX, y: window.scrollY };
    const previousScrollBehavior = document.documentElement.style.scrollBehavior;
    renderPrintView(plans);
    const source = $("#printView").cloneNode(true);
    source.id = `pdfExport-${Date.now()}`;
    source.classList.add("pdf-export-source");
    const host = document.createElement("div"); host.className = "pdf-export-host";
    const style = document.createElement("style"); style.textContent = printableCssText(source.id);
    host.append(style, source); document.body.append(host);
    try {
      await waitForPrintLogos(source);
      // The PDF library measures fixed elements against the viewport. Keep that
      // origin stable while it measures page breaks and clones the document.
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo({ left: 0, top: 0, behavior: "instant" });
      const blob = await window.NapiPdfShare.createPdfBlob(window.html2pdf, source, {
        margin: 0,
        filename,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          logging: false,
          scrollX: 0,
          scrollY: 0,
          backgroundColor: "#ffffff"
        },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: [".print-task-heading", ".print-client-heading", ".print-section"] }
      }, onRendered);
      return window.NapiPdfShare.createPdfFile(blob, filename);
    } finally {
      host.remove();
      window.scrollTo({ left: scrollPosition.x, top: scrollPosition.y, behavior: "instant" });
      document.documentElement.style.scrollBehavior = previousScrollBehavior;
    }
  }
  function downloadPdfFile(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url; link.download = file.name; document.body.append(link); link.click(); link.remove();
    // Mobilon a fájlkezelő később veheti át a blob URL-t, mint a kattintás.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function downloadPlansPdf(plans, filename) {
    const file = await createPlansPdfFile(plans, filename);
    downloadPdfFile(file);
    return file;
  }
  function periodPlans(period) {
    if (dirty) upsertWorkingPlan();
    const reference = workingPlan.date;
    return data.plans.filter(plan => window.NapiDomain.planHasPrintableContent(plan) && planMatchesPeriod(plan, period, reference)).sort((a, b) => a.date.localeCompare(b.date));
  }
  async function printPeriod(period) {
    const plans = periodPlans(period);
    if (!plans.length) { toast("Ebben az időszakban nincs letölthető napi feladat.", true); return; }
    const reference = workingPlan.date;
    const suffix = period === "week" ? `het-${startOfWeek(reference)}` : period === "month" ? `honap-${reference.slice(0, 7)}` : `ev-${reference.slice(0, 4)}`;
    $("#downloadsDialog").close();
    try { await downloadPlansPdf(plans, `napi-feladatok-${suffix}.pdf`); }
    catch (error) { toast(`A PDF nem készíthető el: ${readableError(error)}`, true); }
  }
  window.addEventListener("beforeprint", () => renderPrintView(activePrintPlans || [workingPlan]));
  window.addEventListener("afterprint", () => {
    activePrintPlans = null;
    if (previousDocumentTitle) document.title = previousDocumentTitle;
    previousDocumentTitle = "";
    renderPrintView([workingPlan]);
  });
  $("#printButton").addEventListener("click", async event => {
    const button = event.currentTarget; button.disabled = true; button.textContent = "PDF készítése…";
    try { const plan = selectedActionPlan(); await downloadPlansPdf([plan], `napi-feladatok-${plan.date}.pdf`); toast("A PDF-fájl elkészült és letöltődött."); }
    catch (error) { toast(`A PDF nem készíthető el: ${readableError(error)}`, true); }
    finally { button.disabled = false; button.textContent = "PDF mentése a gépre"; }
  });
  let previewPdfFile = null;
  let previewPdfUrl = null;
  let viberPdfSaved = false;
  const windowsDesktop = /Windows/i.test(navigator.userAgent || "");
  const pdfPreviewDialog = $("#pdfPreviewDialog");
  pdfPreviewDialog.addEventListener("close", () => {
    $("#pdfPreviewPages").replaceChildren();
    $("#openPdfPreviewLink").removeAttribute("href");
    if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    previewPdfUrl = null; previewPdfFile = null; viberPdfSaved = false;
  });
  ["#closePdfPreviewButton", "#discardPdfPreviewButton"].forEach(selector => $(selector).addEventListener("click", () => pdfPreviewDialog.close()));
  async function showPdfPreview() {
    const button = $("#pdfPreviewButton"); button.disabled = true;
    try {
      const plan = selectedActionPlan();
      previewPdfFile = await createPlansPdfFile([plan], `napi-feladatok-${plan.date}.pdf`, (canvas, pdf) => {
        const pages = $("#pdfPreviewPages"); pages.replaceChildren();
        const pageHeight = Math.floor(canvas.width * pdf.internal.pageSize.getHeight() / pdf.internal.pageSize.getWidth());
        for (let index = 0; index < pdf.internal.getNumberOfPages(); index++) {
          const page = document.createElement("canvas"); page.width = canvas.width; page.height = pageHeight;
          const context = page.getContext("2d"); context.fillStyle = "#fff"; context.fillRect(0, 0, page.width, page.height);
          context.drawImage(canvas, 0, index * pageHeight, canvas.width, Math.min(pageHeight, canvas.height - index * pageHeight), 0, 0, canvas.width, Math.min(pageHeight, canvas.height - index * pageHeight));
          const image = document.createElement("img"); image.src = page.toDataURL("image/jpeg", .9); image.alt = `${index + 1}. PDF-oldal`;
          pages.append(image);
        }
      });
      previewPdfUrl = URL.createObjectURL(previewPdfFile);
      $("#pdfPreviewTitle").textContent = `${formatDate(plan.date)} – PDF előnézet`;
      $("#openPdfPreviewLink").href = previewPdfUrl;
      $("#openViberButton").hidden = !windowsDesktop;
      $("#viberFileHelp").hidden = !windowsDesktop;
      $("#sharePdfPreviewButton").hidden = windowsDesktop;
      viberPdfSaved = false;
      $("#openViberButton").disabled = true;
      pdfPreviewDialog.showModal();
    } catch (error) {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
      previewPdfUrl = null; previewPdfFile = null;
      viberPdfSaved = false;
      $("#pdfPreviewPages").replaceChildren();
      toast(`Az előnézet nem készíthető el: ${readableError(error)}`, true);
    } finally { button.disabled = false; }
  }
  $("#pdfPreviewButton").addEventListener("click", () => showPdfPreview());
  $("#savePdfPreviewButton").addEventListener("click", () => { if (previewPdfFile) { downloadPdfFile(previewPdfFile); viberPdfSaved = true; $("#openViberButton").disabled = false; } });
  $("#openViberButton").addEventListener("click", () => {
    if (!windowsDesktop || !previewPdfFile || !viberPdfSaved) return;
    window.location.href = "viber://forward?text=";
  });
  let viberFile = null;
  let viberFileSaved = false;
  const viberFileDialog = $("#viberFileDialog");
  viberFileDialog.addEventListener("close", () => {
    viberFile = null; viberFileSaved = false;
    $("#viberFileName").textContent = "";
    $("#launchViberButton").disabled = true;
  });
  ["#closeViberFileButton", "#dismissViberFileButton"].forEach(selector => $(selector).addEventListener("click", () => viberFileDialog.close()));
  $("#saveViberFileButton").addEventListener("click", () => {
    if (!viberFile) return;
    downloadPdfFile(viberFile);
    viberFileSaved = true;
    $("#launchViberButton").disabled = false;
  });
  $("#launchViberButton").addEventListener("click", () => {
    if (!windowsDesktop || !viberFile || !viberFileSaved) return;
    window.location.href = "viber://forward?text=";
  });
  $("#sharePdfPreviewButton").addEventListener("click", async event => {
    if (!previewPdfFile) return;
    const button = event.currentTarget; button.disabled = true;
    try {
      // A kész fájl friss kattintásból kerül átadásra, PDF-generálási várakozás nélkül.
      if (!await window.NapiPdfShare.shareFile(navigator, previewPdfFile, $("#pdfPreviewTitle").textContent)) {
        toast("Ez a böngésző nem támogatja a fájlmegosztást. Mentsd a PDF-et, majd csatold a Viberben.");
      }
    } catch (error) {
      if (error?.name !== "AbortError") toast(`A PDF megosztása nem sikerült: ${readableError(error)}`, true);
    } finally { button.disabled = false; }
  });
  async function copyText() {
    let text;
    try { text = planText(selectedActionPlan()); }
    catch (error) { toast(readableError(error), true); return; }
    try { await navigator.clipboard.writeText(text); toast("A napi terv szövege a vágólapra került."); }
    catch (_) { const area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.opacity = "0"; document.body.append(area); area.select(); document.execCommand("copy"); area.remove(); toast("A napi terv szövege a vágólapra került."); }
  }
  $("#copyTextButton").addEventListener("click", copyText);
  const shareButton = $("#shareButton");
  const shareButtonLabel = windowsDesktop ? "PDF mentése Viberhez" : "PDF küldése Viberre";
  shareButton.textContent = shareButtonLabel;
  shareButton.title = windowsDesktop ? "PDF mentése és a Viber külön megnyitása a fájl csatolásához" : "A napi terv PDF-fájljának megosztása Viberre";
  shareButton.addEventListener("click", async () => {
    shareButton.disabled = true; shareButton.textContent = "PDF készítése…";
    try {
      const plan = selectedActionPlan();
      const title = `${plan.date} – Napi feladatok`;
      const file = await createPlansPdfFile([plan], `napi-feladatok-${plan.date}.pdf`);
      if (windowsDesktop) {
        viberFile = file; viberFileSaved = false;
        $("#viberFileName").textContent = file.name;
        $("#launchViberButton").disabled = true;
        viberFileDialog.showModal();
        return;
      }
      if (window.NapiPdfShare.supportsFileShare(navigator, file)) {
        await window.NapiPdfShare.shareFile(navigator, file, title);
      } else {
        downloadPdfFile(file);
        toast("Ez a böngésző nem tud fájlt közvetlenül megosztani. A PDF-et letöltöttem; csatold a Viberben.");
      }
    } catch (error) {
      if (error?.name !== "AbortError") toast(`A PDF megosztása nem sikerült: ${readableError(error)}`, true);
    } finally { shareButton.disabled = false; shareButton.textContent = shareButtonLabel; }
  });

  function settingsType() {
    return activeSettingsTab === "workers" ? data.workers : activeSettingsTab === "vehicles" ? data.vehicles : activeSettingsTab === "tools" ? data.tools : activeSettingsTab === "materials" ? data.materials : activeSettingsTab === "templates" ? data.templates : data.customers;
  }
  function recurringSettingsHTML() {
    const editing = data.recurrences.find(item => item.id === editingSettingsId);
    const today = isoToday(); const yearEnd = `${today.slice(0, 4)}-12-31`;
    const customerOptions = customerDirectory.map(customer => `<option value="${escapeHTML(`${customer.name} | ${customer.address}`)}"></option>`).join("");
    const templateOptions = activeSorted(data.templates).map(template => `<option value="${template.id}" ${editing?.templateId === template.id ? "selected" : ""}>${escapeHTML(template.name)}</option>`).join("");
    const weekdays = [[1,"Hétfő"],[2,"Kedd"],[3,"Szerda"],[4,"Csütörtök"],[5,"Péntek"],[6,"Szombat"],[0,"Vasárnap"]].map(([value,label]) => `<option value="${value}" ${Number(editing?.weekday ?? 5) === value ? "selected" : ""}>${label}</option>`).join("");
    const frequencyLabels = { weekly: "Hetente", biweekly: "Kéthetente", monthly: "Havonta", custom: "Egyedi dátumokon" };
    const customDates = (editing?.customDates || []).map(date => `<button class="btn btn-soft" type="button" data-recurring-date="${date}" title="Dátum eltávolítása">${escapeHTML(formatDate(date, { month:"short", day:"numeric" }))} ×</button>`).join("");
    const rows = data.recurrences.map(item => `<div class="settings-row" data-settings-row data-search-key="${escapeHTML(searchKey(`${item.customerName} ${item.address} ${item.jobName}`))}"><div><strong>${escapeHTML(item.customerName)}</strong><p>${escapeHTML(item.address)} · ${escapeHTML(frequencyLabels[item.frequency || "weekly"])} · ${escapeHTML(item.jobName)}</p><p>${escapeHTML(formatDate(item.startDate, { year:"numeric", month:"short", day:"numeric" }))} - ${escapeHTML(formatDate(item.endDate, { year:"numeric", month:"short", day:"numeric" }))}${item.startTime ? ` · kezdés: ${escapeHTML(item.startTime)}` : ""}</p></div><div class="settings-row-actions"><button class="icon-button" type="button" data-recurring-edit="${item.id}" aria-label="Szerkesztés">✎</button><button class="icon-button danger" type="button" data-recurring-delete="${item.id}" aria-label="Törlés">×</button></div></div>`).join("");
    const frequency = editing?.frequency || "weekly";
    return `<div class="settings-editor recurring-editor"><h3>${editing ? "Ismétlődő terv szerkesztése" : "Új ismétlődő terv"}</h3><p class="field-help">A terv hetente, kéthetente, havonta vagy külön kiválasztott napokon is előre beírható.</p><label>Ügyfél és cím<input class="form-control" id="recurringCustomer" list="recurringCustomerOptions" value="${escapeHTML(editing ? `${editing.customerName} | ${editing.address}` : "")}" placeholder="Kezdd el írni az ügyfél nevét" autocomplete="off"><datalist id="recurringCustomerOptions">${customerOptions}</datalist></label><label>Feladat<select class="form-select" id="recurringTemplate"><option value="">Válassz feladatot</option>${templateOptions}</select></label><label>Ismétlődés<select class="form-select" id="recurringFrequency"><option value="weekly" ${frequency === "weekly" ? "selected" : ""}>Hetente</option><option value="biweekly" ${frequency === "biweekly" ? "selected" : ""}>Kéthetente</option><option value="monthly" ${frequency === "monthly" ? "selected" : ""}>Havonta</option><option value="custom" ${frequency === "custom" ? "selected" : ""}>Egyedi dátumokon</option></select></label><label data-recurring-weekday ${["weekly","biweekly"].includes(frequency) ? "" : "hidden"}>Hét napja<select class="form-select" id="recurringWeekday">${weekdays}</select></label><label data-recurring-monthday ${frequency === "monthly" ? "" : "hidden"}>Hónap napja<input class="form-control" id="recurringMonthDay" type="number" min="1" max="31" value="${editing?.monthDay || Number((editing?.startDate || today).slice(8,10))}"></label><div data-recurring-custom ${frequency === "custom" ? "" : "hidden"}><label>Egyedi dátum<input class="form-control" id="recurringCustomDate" type="date"></label><button class="btn btn-soft mt-2" type="button" data-recurring-add-date>＋ Dátum hozzáadása</button><div class="chip-grid mt-2" id="recurringCustomDateList">${customDates}</div></div><div class="form-grid"><label>Első nap<input class="form-control" id="recurringStart" type="date" value="${editing?.startDate || today}"></label><label>Utolsó nap<input class="form-control" id="recurringEnd" type="date" value="${editing?.endDate || yearEnd}"></label><label>Kezdés a címen (nem kötelező)<input class="form-control" id="recurringStartTime" type="time" value="${escapeHTML(editing?.startTime || "")}"></label></div><button class="btn btn-outline-green" type="button" data-recurring-submit>Előre beírás a naptárba</button></div>${searchableSettingsListHTML(rows || `<p class="empty-detail">Még nincs ismétlődő terv.</p>`, data.recurrences.length, "Ismétlődő tervek")}`;
  }
  function renderSettings() {
    $("#settingsDialogTitle").textContent = "Adatok kezelése";
    document.querySelectorAll("[data-settings-tab]").forEach(button => button.classList.toggle("active", button.dataset.settingsTab === activeSettingsTab));
    const container = $("#settingsContent");
    if (activeSettingsTab === "data") {
      container.innerHTML = `<div class="settings-editor"><h3>Helyi ZIP-adatmentés</h3><p>Az alkalmazás biztonsági másolata a <strong>${DATA_FILE_NAME}</strong> fájl. Érdemes időnként letölteni.</p><div class="fallback-actions"><button class="btn btn-outline-green" type="button" data-data-action="choose">Mappa kiválasztása</button><button class="btn btn-soft" type="button" data-data-action="download">ZIP-adatmentés letöltése</button><label class="btn btn-soft mb-0">ZIP-adatmentés visszatöltése<input type="file" data-data-import accept="application/zip,.zip" hidden></label></div></div>`;
      return;
    }
    if (activeSettingsTab === "recurring") { container.innerHTML = recurringSettingsHTML(); return; }
    const list = settingsType(); const editing = list.find(item => item.id === editingSettingsId);
    if (activeSettingsTab === "workers") {
      const selectedColor = validWorkerColor(editing?.color);
      const palette = workerPalette.map(color => `<button class="worker-color-choice" type="button" data-worker-color="${color}" style="--choice-color:${color}" aria-label="${color} szín" aria-pressed="${color === selectedColor}"><span></span></button>`).join("");
      container.innerHTML = `<div class="settings-editor"><h3>${editing ? "Dolgozó szerkesztése" : "Új dolgozó"}</h3><div class="form-grid"><label>Név<input class="form-control" id="settingName" value="${escapeHTML(editing?.name || "")}" maxlength="80"></label><fieldset class="worker-color-editor wide"><legend>Dolgozó színe</legend><div class="worker-color-palette">${palette}</div><label class="worker-custom-color"><span>Egyedi szín</span><input id="settingColor" type="color" value="${selectedColor}"><output id="settingColorCode">${selectedColor.toUpperCase()}</output></label></fieldset><label class="wide"><span><input id="settingManager" type="checkbox" ${editing?.manager ? "checked" : ""}> Csoportvezető</span></label></div><button class="btn btn-outline-green" type="button" data-setting-submit>Mentés</button></div>${settingsListHTML(list, item => item.manager ? "Csoportvezető" : "Dolgozó", true)}`;
    } else if (activeSettingsTab === "materials") {
      container.innerHTML = `<div class="settings-editor"><h3>${editing ? "Anyag szerkesztése" : "Új anyag"}</h3><div class="form-grid"><label>Anyag neve<input class="form-control" id="settingName" value="${escapeHTML(editing?.name || "")}" maxlength="100"></label><label>Mértékegység<input class="form-control" id="settingUnit" value="${escapeHTML(editing?.unit || "")}" maxlength="40" placeholder="például: db, kg, m³"></label><label class="wide">Alapértelmezett beszerzési hely<input class="form-control" id="settingSource" value="${escapeHTML(editing?.source || "")}" maxlength="160"></label></div><button class="btn btn-outline-green" type="button" data-setting-submit>Mentés</button></div>${settingsListHTML(list, item => [item.source, item.unit].filter(Boolean).join(" · "))}`;
    } else if (activeSettingsTab === "vehicles") {
      const selectedColor = validVehicleColor(editing?.color, editing ? list.indexOf(editing) : list.length);
      const palette = vehiclePalette.map((color, index) => `<button class="worker-color-choice" type="button" data-worker-color="${color}" style="--choice-color:${color}" aria-label="${index + 1}. autószín" aria-pressed="${color === selectedColor}"><span></span></button>`).join("");
      container.innerHTML = `<div class="settings-editor"><h3>${editing ? "Autó szerkesztése" : "Új autó"}</h3><div class="form-grid"><label>Név<input class="form-control" id="settingName" value="${escapeHTML(editing?.name || "")}" maxlength="100"></label><fieldset class="worker-color-editor wide"><legend>Autó színe</legend><div class="worker-color-palette">${palette}</div><label class="worker-custom-color"><span>Egyedi szín</span><input id="settingColor" type="color" value="${selectedColor}" aria-label="Egyedi autószín"></label></fieldset></div><button class="btn btn-outline-green" type="button" data-setting-submit>Mentés</button></div>${settingsListHTML(list, () => "Autó", true, false)}`;
    } else if (activeSettingsTab === "tools") {
      container.innerHTML = `<div class="settings-editor"><h3>${editing ? "Eszköz szerkesztése" : "Új eszköz"}</h3><label>Név<input class="form-control" id="settingName" value="${escapeHTML(editing?.name || "")}" maxlength="100"></label><button class="btn btn-outline-green" type="button" data-setting-submit>Mentés</button></div>${settingsListHTML(list)}`;
    } else if (activeSettingsTab === "customers") {
      container.innerHTML = customerDirectorySettingsHTML();
    } else {
      const template = editing || { name: "", note: "", toolIds: [], materials: [], steps: [] };
      const toolNames = template.toolIds.map(id => byId(data.tools, id)?.name).filter(Boolean).join(", ");
      const materialLines = template.materials.map(item => [item.source, item.name, item.unit].join(" | ")).join("\n");
      container.innerHTML = `<div class="settings-editor"><h3>${editing ? "Sablon szerkesztése" : "Új sablon"}</h3><label>Feladat neve<input class="form-control" id="settingName" value="${escapeHTML(template.name)}" maxlength="120"></label><label>Megjegyzés<textarea class="form-control" id="settingNote" rows="3" maxlength="1000" placeholder="A sablonhoz tartozó megjegyzés">${escapeHTML(template.note || "")}</textarea></label><label>Alapértelmezett eszközök vesszővel elválasztva<input class="form-control" id="settingTools" value="${escapeHTML(toolNames)}" placeholder="például: lapát, gereblye"></label><label>Anyagok – soronként: beszerzés helye | megnevezés | mértékegység<textarea class="form-control" id="settingMaterials" rows="3">${escapeHTML(materialLines)}</textarea></label><label>Kivitelezési tudnivalók – soronként egy lépés<textarea class="form-control" id="settingSteps" rows="5">${escapeHTML(template.steps.join("\n"))}</textarea></label><button class="btn btn-outline-green" type="button" data-setting-submit>Mentés</button></div>${settingsListHTML(list, item => [item.note, `${item.steps?.length || 0} lépés`, `${item.toolIds?.length || 0} eszköz`].filter(Boolean).join(" • "))}`;
    }
  }
  function saveRecurringEditor() {
    const value = $("#recurringCustomer")?.value.trim() || ""; const separator = value.indexOf("|");
    const customerName = (separator >= 0 ? value.slice(0, separator) : value).trim(); const address = (separator >= 0 ? value.slice(separator + 1) : "").trim();
    const template = byId(data.templates, $("#recurringTemplate")?.value); let startDate = $("#recurringStart")?.value; let endDate = $("#recurringEnd")?.value;
    if (!customerName || !address) { toast("Válassz ügyfelet és címet a listából.", true); return; }
    if (!template) { toast("Válassz feladatot.", true); return; }
    const frequency = $("#recurringFrequency")?.value || "weekly";
    const customDates = [...document.querySelectorAll("#recurringCustomDateList [data-recurring-date]")].map(button => button.dataset.recurringDate);
    if (frequency === "custom" && !customDates.length) { toast("Adj hozzá legalább egy egyedi dátumot.", true); return; }
    if (frequency === "custom") { customDates.sort(); startDate = customDates[0]; endDate = customDates.at(-1); }
    if (!startDate || !endDate || endDate < startDate) { toast("Ellenőrizd az első és az utolsó napot.", true); return; }
    let item = data.recurrences.find(entry => entry.id === editingSettingsId);
    if (item) removeRecurrence(item.id);
    item = { id: item?.id || uid(), customerName, address, templateId: template.id, jobName: template.name, frequency, weekday: Number($("#recurringWeekday")?.value || 5), monthDay: Number($("#recurringMonthDay")?.value || startDate.slice(8,10)), customDates, startTime: $("#recurringStartTime")?.value || "", startDate, endDate };
    data.recurrences.push(item); materializeRecurrence(item); editingSettingsId = null; persistPendingPlanDates(); markConfigDirty([{ collection: "recurrences", id: item.id, value: deepCopy(item) }], "Ismétlődő tervek elkészítve • szinkronizálás folyamatban"); renderSettings(); renderWeek(); renderMonth();
    toast("Az ismétlődő feladatok bekerültek a naptárba.");
  }
  function settingsListHTML(list, description = () => "", showWorkerColor = false, showColorCode = true) {
    const sorted = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name, "hu"));
    const rows = sorted.map(item => {
      const color = validWorkerColor(item.color);
      const detail = description(item);
      return `<div class="settings-row${item.active === false ? " inactive" : ""}" data-settings-row data-search-key="${escapeHTML(searchKey(`${item.name} ${detail}`))}"><div class="settings-item-copy">${showWorkerColor ? `<span class="worker-list-color" style="--worker-list-color:${color}" aria-hidden="true"></span>` : ""}<span><strong>${escapeHTML(item.name)}</strong><p>${escapeHTML(detail)}${showWorkerColor && showColorCode ? ` • ${color.toUpperCase()}` : ""}</p></span></div><div class="settings-row-actions"><button class="icon-button" type="button" data-setting-edit="${item.id}" aria-label="Szerkesztés">✎</button><button class="icon-button${item.active === false ? "" : " danger"}" type="button" data-setting-toggle="${item.id}" aria-label="${item.active === false ? "Aktiválás" : "Inaktiválás"}">${item.active === false ? "↺" : "×"}</button></div></div>`;
    }).join("");
    return searchableSettingsListHTML(rows, sorted.length);
  }
  function searchableSettingsListHTML(rows, count, title = "Mentett elemek") {
    return `<details class="settings-saved-list"><summary>${escapeHTML(title)} <span>(${count})</span></summary><div class="settings-search"><label>Keresés a mentett adatok között<input class="form-control" type="search" data-settings-search placeholder="Írj be legalább 2 betűt" autocomplete="off"></label><p data-settings-search-info>Írj be legalább 2 betűt a szűréshez.</p></div><div class="settings-list">${rows}</div><p class="settings-no-results" data-settings-no-results hidden>Nincs találat.</p></details>`;
  }
  function filterSettingsList(input) {
    const details = input.closest(".settings-saved-list");
    const query = searchKey(input.value); const active = query.length >= 2;
    let visible = 0;
    details.querySelectorAll("[data-settings-row]").forEach(row => {
      const matches = !active || row.dataset.searchKey.includes(query);
      row.hidden = !matches; if (matches) visible += 1;
    });
    details.querySelector("[data-settings-search-info]").textContent = active ? `${visible} találat` : "Írj be legalább 2 betűt a szűréshez.";
    details.querySelector("[data-settings-no-results]").hidden = visible > 0;
  }
  function setWorkerColor(color) {
    const normalized = validWorkerColor(color); const input = $("#settingColor"); const output = $("#settingColorCode");
    if (input) input.value = normalized; if (output) output.value = normalized.toUpperCase();
    document.querySelectorAll("[data-worker-color]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.workerColor === normalized)));
  }
  function saveSettingEditor() {
    const list = settingsType(); const existing = list.find(item => item.id === editingSettingsId); const name = $("#settingName")?.value.trim(); if (!name) { toast("A név megadása kötelező.", true); return; }
    const item = existing || { id: uid(), active: true, order: list.length };
    const configChanges = [];
    item.name = name;
    if (activeSettingsTab === "workers") { item.color = $("#settingColor").value; item.manager = $("#settingManager").checked; }
    if (activeSettingsTab === "vehicles") item.color = validVehicleColor($("#settingColor").value, list.indexOf(item));
    if (activeSettingsTab === "materials") { item.source = $("#settingSource")?.value.trim() || ""; item.unit = $("#settingUnit")?.value.trim() || ""; }
    if (activeSettingsTab === "customers") item.address = $("#settingAddress").value.trim();
    if (activeSettingsTab === "templates") {
      item.note = $("#settingNote").value.trim();
      const names = $("#settingTools").value.split(",").map(value => value.trim()).filter(Boolean);
      item.toolIds = names.map(nameValue => {
        let tool = data.tools.find(entry => searchKey(entry.name) === searchKey(nameValue));
        if (!tool) { tool = { id: uid(), name: nameValue, active: true, order: data.tools.length }; data.tools.push(tool); configChanges.push({ collection: "tools", id: tool.id, value: deepCopy(tool) }); }
        return tool.id;
      });
      item.materials = $("#settingMaterials").value.split(/\r?\n/).map(line => line.split("|").map(value => value.trim())).filter(parts => parts.some(Boolean)).map(([source = "", materialName = "", unit = ""]) => ({ source, name: materialName, quantity: "", unit })).filter(material => material.name);
      item.steps = $("#settingSteps").value.split(/\r?\n/).map(value => value.trim()).filter(value => value && !searchKey(value).includes("munkanaplo"));
    }
    if (!existing) list.push(item); configChanges.push({ collection: activeSettingsTab, id: item.id, value: deepCopy(item) }); editingSettingsId = null; markConfigDirty(configChanges); renderSettings(); renderTasks();
  }
  $("#settingsButton").addEventListener("click", () => { activeSettingsTab = "workers"; editingSettingsId = null; renderSettings(); $("#settingsDialog").showModal(); });
  $("#settingsDialog").addEventListener("click", async event => {
    const tab = event.target.closest("[data-settings-tab]"); if (tab) { activeSettingsTab = tab.dataset.settingsTab; editingSettingsId = null; renderSettings(); return; }
    if (event.target.closest("[data-recurring-submit]")) { saveRecurringEditor(); return; }
    if (event.target.closest("[data-recurring-add-date]")) {
      const input = $("#recurringCustomDate"); const date = input?.value;
      if (!date) { toast("Válassz dátumot.", true); return; }
      const list = $("#recurringCustomDateList");
      if (!list.querySelector(`[data-recurring-date="${date}"]`)) list.insertAdjacentHTML("beforeend", `<button class="btn btn-soft" type="button" data-recurring-date="${date}" title="Dátum eltávolítása">${escapeHTML(formatDate(date, { month:"short", day:"numeric" }))} ×</button>`);
      input.value = ""; return;
    }
    const recurringDate = event.target.closest("[data-recurring-date]"); if (recurringDate) { recurringDate.remove(); return; }
    const recurringEdit = event.target.closest("[data-recurring-edit]"); if (recurringEdit) { editingSettingsId = recurringEdit.dataset.recurringEdit; renderSettings(); return; }
    const recurringDelete = event.target.closest("[data-recurring-delete]");
    if (recurringDelete) {
      if (!confirm("Törlöd ezt az ismétlődő tervet és az általa előre létrehozott napi feladatokat?")) return;
      const recurrenceId = recurringDelete.dataset.recurringDelete; removeRecurrence(recurrenceId); editingSettingsId = null; persistPendingDeletionDates(); markConfigDirty([{ collection: "recurrences", id: recurrenceId, deleted: true }], "Ismétlődő terv törölve • szinkronizálás folyamatban"); renderSettings(); renderWeek(); renderMonth(); return;
    }
    const directoryAction = event.target.closest("[data-customer-directory]");
    if (directoryAction?.dataset.customerDirectory === "connect") { openCustomerAuth(); return; }
    if (directoryAction?.dataset.customerDirectory === "refresh") { await syncCustomerDirectory({ notify: true }); return; }
    if (directoryAction?.dataset.customerDirectory === "disconnect") { await window.NapiCustomerDirectory.signOut(); customerDirectory = []; customerDirectoryLastSync = null; customerDirectoryState = "disconnected"; renderSettings(); renderTasks(); toast("Az ügyféllista leválasztva, a helyi gyorsítótár törölve."); return; }
    const colorChoice = event.target.closest("[data-worker-color]");
    if (colorChoice) { event.preventDefault(); setWorkerColor(colorChoice.dataset.workerColor); return; }
    if (event.target.closest("[data-setting-submit]")) { event.preventDefault(); saveSettingEditor(); return; }
    const edit = event.target.closest("[data-setting-edit]");
    if (edit) { event.preventDefault(); editingSettingsId = edit.dataset.settingEdit; renderSettings(); $("#settingsContent").scrollTop = 0; return; }
    const toggle = event.target.closest("[data-setting-toggle]"); if (toggle) { const item = settingsType().find(entry => entry.id === toggle.dataset.settingToggle); if (item) { item.active = item.active === false; markConfigDirty([{ collection: activeSettingsTab, id: item.id, value: deepCopy(item) }]); renderSettings(); renderTasks(); } return; }
    const dataAction = event.target.closest("[data-data-action]"); if (dataAction?.dataset.dataAction === "choose") chooseFolder(); if (dataAction?.dataset.dataAction === "download") downloadData();
  });
  $("#settingsDialog").addEventListener("input", event => {
    if (event.target.matches("#settingColor")) setWorkerColor(event.target.value);
    if (event.target.matches("[data-settings-search]")) filterSettingsList(event.target);
  });
  $("#settingsDialog").addEventListener("change", event => {
    if (event.target.matches("[data-data-import]")) importDataFile(event.target.files[0]);
    if (event.target.matches("#recurringFrequency")) {
      const frequency = event.target.value;
      $("[data-recurring-weekday]").hidden = !["weekly", "biweekly"].includes(frequency);
      $("[data-recurring-monthday]").hidden = frequency !== "monthly";
      $("[data-recurring-custom]").hidden = frequency !== "custom";
    }
  });
  $("#planDate").addEventListener("change", event => changeDate(event.target.value));
  $("#meetingInput").addEventListener("input", event => { workingPlan.meeting = event.target.value; markDirty(); });
  $("#stopsInput").addEventListener("input", event => { workingPlan.stops = event.target.value; markDirty(); });
  $("#generalNoteInput").addEventListener("input", event => { workingPlan.generalNote = event.target.value; markDirty(); });
  $("#todayButton").addEventListener("click", () => changeDate(dateOffset(isoToday(), 1)));
  $("#folderButton").addEventListener("click", chooseFolder); $("#refreshButton").addEventListener("click", refreshApplication);
  function pushNotificationsSupported() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }
  function vapidKeyBytes(value) {
    const padding = "=".repeat((4 - value.length % 4) % 4);
    const raw = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from([...raw].map(character => character.charCodeAt(0)));
  }
  async function currentPushSubscription() {
    if (!pushNotificationsSupported()) return null;
    const registration = await navigator.serviceWorker.ready;
    return registration.pushManager.getSubscription();
  }
  async function renewPushSubscription() {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      try { await window.NapiCloudSync.disablePushSubscription(subscription.endpoint); } catch (_) { /* A helyi megújítás ettől még folytatható. */ }
      await subscription.unsubscribe();
    }
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(window.NapiCloudSync.vapidPublicKey) });
    const deviceName = localStorage.getItem(NOTIFICATION_DEVICE_KEY) || "Android telefon";
    await window.NapiCloudSync.savePushSubscription(subscription, deviceName);
    return subscription;
  }
  async function ensurePushSubscription() {
    if (!pushNotificationsSupported() || Notification.permission !== "granted" || !window.NapiCustomerDirectory?.hasSession?.()) return null;
    const subscription = await currentPushSubscription();
    if (!subscription) return renewPushSubscription();
    const state = await window.NapiCloudSync.getPushSubscriptionState(subscription.endpoint);
    if (!state?.enabled) return renewPushSubscription();
    const deviceName = localStorage.getItem(NOTIFICATION_DEVICE_KEY) || "Android telefon";
    await window.NapiCloudSync.savePushSubscription(subscription, deviceName);
    return subscription;
  }
  async function refreshNotificationDialog() {
    const status = $("#notificationStatus");
    if (!pushNotificationsSupported()) {
      status.textContent = "Ezen a böngészőn nem használhatók telefonos értesítések.";
      $("#enableNotificationsButton").hidden = true;
      $("#disableNotificationsButton").hidden = true;
      return;
    }
    const subscription = await currentPushSubscription();
    let enabled = Notification.permission === "granted" && Boolean(subscription);
    if (enabled && window.NapiCustomerDirectory?.hasSession?.()) {
      const state = await window.NapiCloudSync.getPushSubscriptionState(subscription.endpoint);
      enabled = Boolean(state?.enabled);
    }
    status.textContent = enabled ? "Az értesítések be vannak kapcsolva ezen az eszközön." : Notification.permission === "denied" ? "Az értesítést a böngésző beállításaiban letiltottad." : "Az értesítések még nincsenek bekapcsolva ezen az eszközön.";
    $("#enableNotificationsButton").hidden = enabled;
    $("#disableNotificationsButton").hidden = !subscription;
  }
  async function openNotificationDialog() {
    $("#notificationDeviceName").value = localStorage.getItem(NOTIFICATION_DEVICE_KEY) || "Android telefon";
    $("#notificationDialog").showModal();
    await refreshNotificationDialog();
  }
  $("#notificationButton").addEventListener("click", openNotificationDialog);
  $("#enableNotificationsButton").addEventListener("click", async () => {
    const button = $("#enableNotificationsButton");
    if (!window.NapiCustomerDirectory?.hasSession?.()) { $("#notificationStatus").textContent = "Előbb csatlakoztasd ezt az eszközt a Belépés gombbal."; return; }
    button.disabled = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Az értesítési engedély nem lett megadva.");
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      const state = subscription ? await window.NapiCloudSync.getPushSubscriptionState(subscription.endpoint) : null;
      if (subscription && !state?.enabled) {
        await subscription.unsubscribe();
        subscription = null;
      }
      if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(window.NapiCloudSync.vapidPublicKey) });
      const deviceName = $("#notificationDeviceName").value.trim() || "Android telefon";
      localStorage.setItem(NOTIFICATION_DEVICE_KEY, deviceName);
      await window.NapiCloudSync.savePushSubscription(subscription, deviceName);
      await refreshNotificationDialog();
      toast("Az értesítések bekapcsolva ezen az eszközön.");
    } catch (error) { $("#notificationStatus").textContent = readableError(error); }
    finally { button.disabled = false; }
  });
  $("#disableNotificationsButton").addEventListener("click", async () => {
    const button = $("#disableNotificationsButton"); button.disabled = true;
    try {
      const subscription = await currentPushSubscription();
      if (subscription) { await window.NapiCloudSync.disablePushSubscription(subscription.endpoint); await subscription.unsubscribe(); }
      await refreshNotificationDialog();
      toast("Az értesítések kikapcsolva ezen az eszközön.");
    } catch (error) { $("#notificationStatus").textContent = readableError(error); }
    finally { button.disabled = false; }
  });
  function updateDownloadPeriodLabels() {
    const reference = workingPlan.date; const weekStart = startOfWeek(reference); const weekEnd = dateOffset(weekStart, 6);
    $("#downloadWeekRange").textContent = `${formatDate(weekStart, { year: "numeric", month: "long", day: "numeric" })} – ${formatDate(weekEnd, { year: "numeric", month: "long", day: "numeric" })}`;
    $("#downloadMonthRange").textContent = formatDate(reference, { year: "numeric", month: "long" });
    $("#downloadYearRange").textContent = `${reference.slice(0, 4)}. év`;
  }
  $("#downloadButton").addEventListener("click", () => {
    updateDownloadPeriodLabels();
    $("#downloadsDialog").showModal();
  });
  $("#downloadsDialog").addEventListener("click", event => {
    const printPeriodButton = event.target.closest("[data-print-period]");
    if (printPeriodButton) printPeriod(printPeriodButton.dataset.printPeriod);
  });
  function appRunsStandalone() { return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true; }
  function updateInstallButtons() {
    const installed = appRunsStandalone() || localStorage.getItem(INSTALLED_KEY) === "true";
    const available = Boolean(installPrompt);
    $("#quickInstallButton").hidden = installed || !available;
    $("#installAppButton").hidden = installed;
    $("#installAppButton").disabled = !available;
    $("#installAppHint").textContent = available ? "Telepítés erre az eszközre" : "A telepítési lehetőség betöltése folyamatban";
  }
  async function installApplication() {
    if (appRunsStandalone()) { toast("Az alkalmazás már telepítve van ezen az eszközön."); return; }
    if (!installPrompt) { updateInstallButtons(); toast("A telepítés még nem érhető el. Frissítsd az oldalt, majd nyisd meg újra a Letöltések ablakot.", true); return; }
    if ($("#downloadsDialog").open) $("#downloadsDialog").close();
    await installPrompt.prompt(); const choice = await installPrompt.userChoice; installPrompt = null;
    if (choice.outcome === "accepted") localStorage.setItem(INSTALLED_KEY, "true");
    updateInstallButtons();
  }
  $("#installAppButton").addEventListener("click", installApplication);
  $("#quickInstallButton").addEventListener("click", installApplication);
  $("#saveButton").addEventListener("click", async () => { try { await saveCurrentPlan(); } catch (error) { $("#saveState").textContent = "Mentési hiba"; toast(`A mentés nem sikerült: ${readableError(error)}`, true); } });
  $("#deleteDayButton").addEventListener("click", async () => { await deleteDay(workingPlan.date); });
  $("#downloadDataButton").addEventListener("click", downloadData); $("#openDataInput").addEventListener("change", event => importDataFile(event.target.files[0]));
  document.addEventListener("pointerdown", event => { const button = event.target.closest("[data-tooltip]"); if (button && event.pointerType !== "mouse") button.dataset.tooltipVisible = "true"; });
  ["pointerup", "pointercancel"].forEach(type => document.addEventListener(type, () => document.querySelectorAll("[data-tooltip-visible]").forEach(button => button.removeAttribute("data-tooltip-visible"))));
  document.addEventListener("click", event => event.target.closest("[data-tooltip]")?.removeAttribute("data-tooltip-visible"));
  window.addEventListener("beforeunload", event => { if (!dirty || allowPageReload) return; event.preventDefault(); event.returnValue = ""; });
  window.addEventListener("beforeinstallprompt", event => { event.preventDefault(); installPrompt = event; localStorage.removeItem(INSTALLED_KEY); updateInstallButtons(); });
  window.addEventListener("appinstalled", () => { installPrompt = null; localStorage.setItem(INSTALLED_KEY, "true"); updateInstallButtons(); toast("A Napi feladatok app telepítése sikerült."); });
  async function refreshSharedDataSilently({ includeCustomers = false } = {}) {
    if (document.hidden || !navigator.onLine || !window.NapiCustomerDirectory?.hasSession?.()) return;
    if (includeCustomers) await syncCustomerDirectory();
    await pullSharedData();
    if (cloudConfigDirty || pendingCloudDeletedDates.size || pendingCloudPlanDates.size) await pushCurrentState();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshSharedDataSilently({ includeCustomers: true }); });
  window.addEventListener("focus", () => refreshSharedDataSilently({ includeCustomers: true }));
  window.addEventListener("pageshow", () => refreshSharedDataSilently({ includeCustomers: true }));
  window.addEventListener("storage", event => {
    if (event.key !== LOCAL_DATA_KEY || !event.newValue || dirty) return;
    try {
      data = normalizeData(JSON.parse(event.newValue));
      loadPlan(workingPlan.date, { preserveCalendarPosition: true, preserveEditorState: true });
      renderWeek(); renderMonth();
    } catch (_) { /* A kovetkezo hatterszinkron ujra probalkozik. */ }
  });
  window.addEventListener("online", () => { if (window.NapiCustomerDirectory?.hasSession?.()) { syncCustomerDirectory(); pullSharedData({ initial: true }).then(() => pushCurrentState()); } });
  setInterval(() => { if (!document.hidden && navigator.onLine && window.NapiCustomerDirectory?.hasSession?.()) syncCustomerDirectory(); }, 15000);
  setInterval(refreshSharedDataSilently, 2000);

  async function initialize() {
    const today = isoToday();
    let initialDate = today;
    const linkedDate = new URLSearchParams(window.location.search).get("date");
    if (/^\d{4}-\d{2}-\d{2}$/.test(linkedDate || "")) initialDate = linkedDate;
    try {
      const updateReloadDate = sessionStorage.getItem(UPDATE_RELOAD_DATE_KEY);
      sessionStorage.removeItem(UPDATE_RELOAD_DATE_KEY);
      if (/^\d{4}-\d{2}-\d{2}$/.test(updateReloadDate || "")) initialDate = updateReloadDate;
    } catch (_) { /* Normál indításkor a mai nap nyílik meg. */ }
    $("#planDate").value = initialDate;
    try {
      const storedData = JSON.parse(localStorage.getItem(LOCAL_DATA_KEY));
      if (storedData) data = normalizeData(storedData);
    } catch (_) { /* Hibás helyi mentést figyelmen kívül hagyunk. */ }
    if (!directoryHandle) {
      try {
        const recovery = JSON.parse(localStorage.getItem(RECOVERY_KEY));
        if (recovery?.data) {
          const recovered = recovery.workingPlan ? normalizeData({ ...recovery.data, plans: [recovery.workingPlan] }).plans[0] : null;
          if (recovered?.date === initialDate) {
            data = normalizeData(recovery.data);
            workingPlan = recovered;
            workingPlan.meeting = typeof workingPlan.meeting === "string" ? workingPlan.meeting : DEFAULT_MEETING;
            workingPlan.stops = typeof workingPlan.stops === "string" ? workingPlan.stops : DEFAULT_STOPS;
            workingPlan.generalNote = String(workingPlan.generalNote || "");
            $("#meetingInput").value = workingPlan.meeting; $("#stopsInput").value = workingPlan.stops; $("#generalNoteInput").value = workingPlan.generalNote; dirty = true;
          } else localStorage.removeItem(RECOVERY_KEY);
        }
      } catch (_) { /* Hibás helyreállítási adatot figyelmen kívül hagyunk. */ }
    }
    updateStorageStatus();
    setWeekAnchor(initialDate); setMonthAnchor(initialDate.slice(0, 7));
    if (!dirty) loadPlan(initialDate, { preserveCalendarPosition: true }); else { renderWorkItems(); renderTasks(); $("#saveState").textContent = "Helyreállított piszkozat • mentés szükséges"; }
    renderWeek();
    renderMonth();
    if (navigator.onLine && window.NapiCustomerDirectory?.hasSession?.()) { await syncCustomerDirectory(); await pullSharedData({ initial: true }); if (cloudConfigDirty || pendingCloudDeletedDates.size || pendingCloudPlanDates.size) await pushCurrentState(); }
    if (appRunsStandalone()) localStorage.setItem(INSTALLED_KEY, "true");
    updateInstallButtons();
    $("#notificationButton").hidden = !pushNotificationsSupported();
    if ("serviceWorker" in navigator) {
      let reloadingForUpdate = false;
      navigator.serviceWorker.addEventListener("controllerchange", async () => {
        if (reloadingForUpdate) return;
        reloadingForUpdate = true;
        while (dirty || document.querySelector("dialog[open]") || document.activeElement?.closest?.("#taskList .task-card")) {
          await new Promise(resolve => setTimeout(resolve, 750));
        }
        try { sessionStorage.setItem(UPDATE_RELOAD_DATE_KEY, workingPlan.date); } catch (_) { /* A frissítés ettől még folytatható. */ }
        allowPageReload = true;
        window.location.reload();
      });
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(async registration => {
        await registration.update();
        try { await ensurePushSubscription(); } catch (error) { console.warn("Az értesítési kapcsolat automatikus megújítása most nem sikerült.", error); }
        setInterval(() => { if (!document.hidden && navigator.onLine) registration.update(); }, 60000);
      }).catch(() => {});
    }
  }
  initialize();
})();
