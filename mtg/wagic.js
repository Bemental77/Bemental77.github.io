// include: shell.js
// include: minimum_runtime_check.js
// end include: minimum_runtime_check.js
// The Module object: Our interface to the outside world. We import
// and export values on it. There are various ways Module can be used:
// 1. Not defined. We create it here
// 2. A function parameter, function(moduleArg) => Promise<Module>
// 3. pre-run appended it, var Module = {}; ..generated code..
// 4. External script tag defines var Module.
// We need to check if Module already exists (e.g. case 3 above).
// Substitution will be replaced with actual code on later stage of the build,
// this way Closure Compiler will not mangle it (e.g. case 4. above).
// Note that if you want to run closure, and also to use Module
// after the generated code, you will need to define   var Module = {};
// before the code. Then that object will be used in the code, and you
// can continue to use Module afterwards as well.
var Module = typeof Module !== "undefined" ? Module : {};

// Determine the runtime environment we are in. You can customize this by
// setting the ENVIRONMENT setting at compile time.
// Attempt to auto-detect the environment
var ENVIRONMENT_IS_WEB = !!globalThis.window;

var ENVIRONMENT_IS_WORKER = !!globalThis.WorkerGlobalScope;

// N.b. Electron.js environment is simultaneously a NODE-environment, but
// also a web environment.
var ENVIRONMENT_IS_NODE = globalThis.process?.versions?.node && globalThis.process?.type != "renderer";

var ENVIRONMENT_IS_SHELL = !ENVIRONMENT_IS_WEB && !ENVIRONMENT_IS_NODE && !ENVIRONMENT_IS_WORKER;

// Three configurations we can be running in:
// 1) We could be the application main() thread running in the main JS UI thread. (ENVIRONMENT_IS_WORKER == false and ENVIRONMENT_IS_PTHREAD == false)
// 2) We could be the application main() running directly in a worker. (ENVIRONMENT_IS_WORKER == true, ENVIRONMENT_IS_PTHREAD == false)
// 3) We could be an application pthread running in a worker. (ENVIRONMENT_IS_WORKER == true and ENVIRONMENT_IS_PTHREAD == true)
// The way we signal to a worker that it is hosting a pthread is to construct
// it with a specific name.
var ENVIRONMENT_IS_PTHREAD = ENVIRONMENT_IS_WORKER && globalThis.name == "em-pthread";

if (ENVIRONMENT_IS_NODE) {
  var worker_threads = require("node:worker_threads");
  globalThis.Worker = worker_threads.Worker;
  ENVIRONMENT_IS_WORKER = !worker_threads.isMainThread;
  // Under node we set `workerData` to `em-pthread` to signal that the worker
  // is hosting a pthread.
  ENVIRONMENT_IS_PTHREAD = ENVIRONMENT_IS_WORKER && worker_threads.workerData == "em-pthread";
}

// --pre-jses are emitted after the Module integration code, so that they can
// refer to Module (if they choose; they can also define Module)
// include: C:\Users\Admin\AppData\Local\Temp\tmpck2vvh20.js
if (!Module["expectedDataFileDownloads"]) Module["expectedDataFileDownloads"] = 0;

Module["expectedDataFileDownloads"]++;

((() => {
  // Do not attempt to redownload the virtual filesystem data when in a pthread or a Wasm Worker context.
  var isPthread = typeof ENVIRONMENT_IS_PTHREAD !== "undefined" && ENVIRONMENT_IS_PTHREAD;
  var isWasmWorker = typeof ENVIRONMENT_IS_WASM_WORKER !== "undefined" && ENVIRONMENT_IS_WASM_WORKER;
  if (isPthread || isWasmWorker) return;
  var isNode = globalThis.process && globalThis.process.versions && globalThis.process.versions.node && globalThis.process.type != "renderer";
  async function loadPackage(metadata) {
    var PACKAGE_PATH = "";
    if (typeof window === "object") {
      PACKAGE_PATH = window["encodeURIComponent"](window.location.pathname.substring(0, window.location.pathname.lastIndexOf("/")) + "/");
    } else if (typeof process === "undefined" && typeof location !== "undefined") {
      // web worker
      PACKAGE_PATH = encodeURIComponent(location.pathname.substring(0, location.pathname.lastIndexOf("/")) + "/");
    }
    var PACKAGE_NAME = "C:/Users/Admin/Dev/wagic-wasm/dist/wagic.data";
    var REMOTE_PACKAGE_BASE = "wagic.data";
    var REMOTE_PACKAGE_NAME = Module["locateFile"] ? Module["locateFile"](REMOTE_PACKAGE_BASE, "") : REMOTE_PACKAGE_BASE;
    var REMOTE_PACKAGE_SIZE = metadata["remote_package_size"];
    async function fetchRemotePackage(packageName, packageSize) {
      if (isNode) {
        var contents = require("fs").readFileSync(packageName);
        return new Uint8Array(contents).buffer;
      }
      if (!Module["dataFileDownloads"]) Module["dataFileDownloads"] = {};
      try {
        var response = await fetch(packageName);
      } catch (e) {
        throw new Error(`Network Error: ${packageName}`, {
          e
        });
      }
      if (!response.ok) {
        throw new Error(`${response.status}: ${response.url}`);
      }
      const chunks = [];
      const headers = response.headers;
      const total = Number(headers.get("Content-Length") || packageSize);
      let loaded = 0;
      Module["setStatus"] && Module["setStatus"]("Downloading data...");
      const reader = response.body.getReader();
      while (1) {
        var {done, value} = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.length;
        Module["dataFileDownloads"][packageName] = {
          loaded,
          total
        };
        let totalLoaded = 0;
        let totalSize = 0;
        for (const download of Object.values(Module["dataFileDownloads"])) {
          totalLoaded += download.loaded;
          totalSize += download.total;
        }
        Module["setStatus"] && Module["setStatus"](`Downloading data... (${totalLoaded}/${totalSize})`);
      }
      const packageData = new Uint8Array(chunks.map(c => c.length).reduce((a, b) => a + b, 0));
      let offset = 0;
      for (const chunk of chunks) {
        packageData.set(chunk, offset);
        offset += chunk.length;
      }
      return packageData.buffer;
    }
    var fetchPromise;
    var fetched = Module["getPreloadedPackage"] && Module["getPreloadedPackage"](REMOTE_PACKAGE_NAME, REMOTE_PACKAGE_SIZE);
    if (!fetched) {
      // Note that we don't use await here because we want to execute the
      // the rest of this function immediately.
      fetchPromise = fetchRemotePackage(REMOTE_PACKAGE_NAME, REMOTE_PACKAGE_SIZE);
    }
    async function runWithFS(Module) {
      function assert(check, msg) {
        if (!check) throw new Error(msg);
      }
      Module["FS_createPath"]("/", "Res", true, true);
      Module["FS_createPath"]("/Res", "ai", true, true);
      Module["FS_createPath"]("/Res/ai", "baka", true, true);
      Module["FS_createPath"]("/Res/ai/baka", "avatars", true, true);
      Module["FS_createPath"]("/Res", "campaigns", true, true);
      Module["FS_createPath"]("/Res/campaigns", "01.Where it all begins", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "_gfx", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "_sfx", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "attack", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "block", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "cast_spell_1", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "cast_spell_2", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "first_duel", true, true);
      Module["FS_createPath"]("/Res/campaigns/01.Where it all begins", "tap_mana", true, true);
      Module["FS_createPath"]("/Res/campaigns", "Game Manual", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "_gfx", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "attack", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "block", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "cast_spell_1", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "cast_spell_2", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "interrupt", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "play_land", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "play_target", true, true);
      Module["FS_createPath"]("/Res/campaigns/Game Manual", "tap_mana", true, true);
      Module["FS_createPath"]("/Res", "graphics", true, true);
      Module["FS_createPath"]("/Res/graphics", "counters", true, true);
      Module["FS_createPath"]("/Res/graphics", "wallpapers", true, true);
      Module["FS_createPath"]("/Res", "lang", true, true);
      Module["FS_createPath"]("/Res", "missing_cards_by_sets", true, true);
      Module["FS_createPath"]("/Res", "oldthemes", true, true);
      Module["FS_createPath"]("/Res/oldthemes", "Christmas", true, true);
      Module["FS_createPath"]("/Res/oldthemes", "Classic", true, true);
      Module["FS_createPath"]("/Res/oldthemes", "Gemstones", true, true);
      Module["FS_createPath"]("/Res/oldthemes", "Green", true, true);
      Module["FS_createPath"]("/Res/oldthemes", "Inverted", true, true);
      Module["FS_createPath"]("/Res/oldthemes", "White Shrine", true, true);
      Module["FS_createPath"]("/Res", "packs", true, true);
      Module["FS_createPath"]("/Res", "player", true, true);
      Module["FS_createPath"]("/Res/player", "premade", true, true);
      Module["FS_createPath"]("/Res", "rules", true, true);
      Module["FS_createPath"]("/Res", "sets", true, true);
      Module["FS_createPath"]("/Res/sets", "10E", true, true);
      Module["FS_createPath"]("/Res/sets", "2ED", true, true);
      Module["FS_createPath"]("/Res/sets", "2X2", true, true);
      Module["FS_createPath"]("/Res/sets", "2XM", true, true);
      Module["FS_createPath"]("/Res/sets", "4ED", true, true);
      Module["FS_createPath"]("/Res/sets", "5DN", true, true);
      Module["FS_createPath"]("/Res/sets", "5ED", true, true);
      Module["FS_createPath"]("/Res/sets", "6ED", true, true);
      Module["FS_createPath"]("/Res/sets", "7ED", true, true);
      Module["FS_createPath"]("/Res/sets", "8ED", true, true);
      Module["FS_createPath"]("/Res/sets", "9ED", true, true);
      Module["FS_createPath"]("/Res/sets", "A25", true, true);
      Module["FS_createPath"]("/Res/sets", "AER", true, true);
      Module["FS_createPath"]("/Res/sets", "AFC", true, true);
      Module["FS_createPath"]("/Res/sets", "AFR", true, true);
      Module["FS_createPath"]("/Res/sets", "AKH", true, true);
      Module["FS_createPath"]("/Res/sets", "AKR", true, true);
      Module["FS_createPath"]("/Res/sets", "ALA", true, true);
      Module["FS_createPath"]("/Res/sets", "ALL", true, true);
      Module["FS_createPath"]("/Res/sets", "ANA", true, true);
      Module["FS_createPath"]("/Res/sets", "ANB", true, true);
      Module["FS_createPath"]("/Res/sets", "APC", true, true);
      Module["FS_createPath"]("/Res/sets", "ARB", true, true);
      Module["FS_createPath"]("/Res/sets", "ARC", true, true);
      Module["FS_createPath"]("/Res/sets", "ARN", true, true);
      Module["FS_createPath"]("/Res/sets", "ATH", true, true);
      Module["FS_createPath"]("/Res/sets", "ATQ", true, true);
      Module["FS_createPath"]("/Res/sets", "AVN", true, true);
      Module["FS_createPath"]("/Res/sets", "AVR", true, true);
      Module["FS_createPath"]("/Res/sets", "BBD", true, true);
      Module["FS_createPath"]("/Res/sets", "BFZ", true, true);
      Module["FS_createPath"]("/Res/sets", "BIG", true, true);
      Module["FS_createPath"]("/Res/sets", "BLB", true, true);
      Module["FS_createPath"]("/Res/sets", "BLC", true, true);
      Module["FS_createPath"]("/Res/sets", "BNG", true, true);
      Module["FS_createPath"]("/Res/sets", "BOK", true, true);
      Module["FS_createPath"]("/Res/sets", "BRB", true, true);
      Module["FS_createPath"]("/Res/sets", "BRC", true, true);
      Module["FS_createPath"]("/Res/sets", "BRO", true, true);
      Module["FS_createPath"]("/Res/sets", "BRR", true, true);
      Module["FS_createPath"]("/Res/sets", "BTD", true, true);
      Module["FS_createPath"]("/Res/sets", "BVC", true, true);
      Module["FS_createPath"]("/Res/sets", "C13", true, true);
      Module["FS_createPath"]("/Res/sets", "C14", true, true);
      Module["FS_createPath"]("/Res/sets", "C15", true, true);
      Module["FS_createPath"]("/Res/sets", "C16", true, true);
      Module["FS_createPath"]("/Res/sets", "C17", true, true);
      Module["FS_createPath"]("/Res/sets", "C18", true, true);
      Module["FS_createPath"]("/Res/sets", "C19", true, true);
      Module["FS_createPath"]("/Res/sets", "C20", true, true);
      Module["FS_createPath"]("/Res/sets", "C21", true, true);
      Module["FS_createPath"]("/Res/sets", "CC1", true, true);
      Module["FS_createPath"]("/Res/sets", "CC2", true, true);
      Module["FS_createPath"]("/Res/sets", "CFX", true, true);
      Module["FS_createPath"]("/Res/sets", "CHK", true, true);
      Module["FS_createPath"]("/Res/sets", "CHR", true, true);
      Module["FS_createPath"]("/Res/sets", "CLB", true, true);
      Module["FS_createPath"]("/Res/sets", "CLU", true, true);
      Module["FS_createPath"]("/Res/sets", "CM1", true, true);
      Module["FS_createPath"]("/Res/sets", "CM2", true, true);
      Module["FS_createPath"]("/Res/sets", "CMA", true, true);
      Module["FS_createPath"]("/Res/sets", "CMD", true, true);
      Module["FS_createPath"]("/Res/sets", "CMM", true, true);
      Module["FS_createPath"]("/Res/sets", "CMR", true, true);
      Module["FS_createPath"]("/Res/sets", "CN2", true, true);
      Module["FS_createPath"]("/Res/sets", "CNS", true, true);
      Module["FS_createPath"]("/Res/sets", "CSP", true, true);
      Module["FS_createPath"]("/Res/sets", "DBL", true, true);
      Module["FS_createPath"]("/Res/sets", "DDN", true, true);
      Module["FS_createPath"]("/Res/sets", "DDR", true, true);
      Module["FS_createPath"]("/Res/sets", "DDS", true, true);
      Module["FS_createPath"]("/Res/sets", "DDT", true, true);
      Module["FS_createPath"]("/Res/sets", "DDU", true, true);
      Module["FS_createPath"]("/Res/sets", "DFT", true, true);
      Module["FS_createPath"]("/Res/sets", "DGM", true, true);
      Module["FS_createPath"]("/Res/sets", "DIS", true, true);
      Module["FS_createPath"]("/Res/sets", "DKA", true, true);
      Module["FS_createPath"]("/Res/sets", "DM", true, true);
      Module["FS_createPath"]("/Res/sets", "DMC", true, true);
      Module["FS_createPath"]("/Res/sets", "DMR", true, true);
      Module["FS_createPath"]("/Res/sets", "DMU", true, true);
      Module["FS_createPath"]("/Res/sets", "DOM", true, true);
      Module["FS_createPath"]("/Res/sets", "DPA", true, true);
      Module["FS_createPath"]("/Res/sets", "DRC", true, true);
      Module["FS_createPath"]("/Res/sets", "DRK", true, true);
      Module["FS_createPath"]("/Res/sets", "DSC", true, true);
      Module["FS_createPath"]("/Res/sets", "DSK", true, true);
      Module["FS_createPath"]("/Res/sets", "DST", true, true);
      Module["FS_createPath"]("/Res/sets", "DTK", true, true);
      Module["FS_createPath"]("/Res/sets", "DVD", true, true);
      Module["FS_createPath"]("/Res/sets", "E01", true, true);
      Module["FS_createPath"]("/Res/sets", "E02", true, true);
      Module["FS_createPath"]("/Res/sets", "ELD", true, true);
      Module["FS_createPath"]("/Res/sets", "EMA", true, true);
      Module["FS_createPath"]("/Res/sets", "EMN", true, true);
      Module["FS_createPath"]("/Res/sets", "EVE", true, true);
      Module["FS_createPath"]("/Res/sets", "EVG", true, true);
      Module["FS_createPath"]("/Res/sets", "EVK", true, true);
      Module["FS_createPath"]("/Res/sets", "EVT", true, true);
      Module["FS_createPath"]("/Res/sets", "EXO", true, true);
      Module["FS_createPath"]("/Res/sets", "EXP", true, true);
      Module["FS_createPath"]("/Res/sets", "FDN", true, true);
      Module["FS_createPath"]("/Res/sets", "FEM", true, true);
      Module["FS_createPath"]("/Res/sets", "FRF", true, true);
      Module["FS_createPath"]("/Res/sets", "FUT", true, true);
      Module["FS_createPath"]("/Res/sets", "FVD", true, true);
      Module["FS_createPath"]("/Res/sets", "FVE", true, true);
      Module["FS_createPath"]("/Res/sets", "FVL", true, true);
      Module["FS_createPath"]("/Res/sets", "FVR", true, true);
      Module["FS_createPath"]("/Res/sets", "GK1", true, true);
      Module["FS_createPath"]("/Res/sets", "GK2", true, true);
      Module["FS_createPath"]("/Res/sets", "GN2", true, true);
      Module["FS_createPath"]("/Res/sets", "GNT", true, true);
      Module["FS_createPath"]("/Res/sets", "GPT", true, true);
      Module["FS_createPath"]("/Res/sets", "GRN", true, true);
      Module["FS_createPath"]("/Res/sets", "GS1", true, true);
      Module["FS_createPath"]("/Res/sets", "GTC", true, true);
      Module["FS_createPath"]("/Res/sets", "GVL", true, true);
      Module["FS_createPath"]("/Res/sets", "H17", true, true);
      Module["FS_createPath"]("/Res/sets", "H1R", true, true);
      Module["FS_createPath"]("/Res/sets", "HA1", true, true);
      Module["FS_createPath"]("/Res/sets", "HA2", true, true);
      Module["FS_createPath"]("/Res/sets", "HA3", true, true);
      Module["FS_createPath"]("/Res/sets", "HA4", true, true);
      Module["FS_createPath"]("/Res/sets", "HA5", true, true);
      Module["FS_createPath"]("/Res/sets", "HML", true, true);
      Module["FS_createPath"]("/Res/sets", "HOP", true, true);
      Module["FS_createPath"]("/Res/sets", "HOU", true, true);
      Module["FS_createPath"]("/Res/sets", "HTR", true, true);
      Module["FS_createPath"]("/Res/sets", "HTR17", true, true);
      Module["FS_createPath"]("/Res/sets", "HTR18", true, true);
      Module["FS_createPath"]("/Res/sets", "HTR19", true, true);
      Module["FS_createPath"]("/Res/sets", "HVM", true, true);
      Module["FS_createPath"]("/Res/sets", "ICE", true, true);
      Module["FS_createPath"]("/Res/sets", "IKO", true, true);
      Module["FS_createPath"]("/Res/sets", "IMA", true, true);
      Module["FS_createPath"]("/Res/sets", "INR", true, true);
      Module["FS_createPath"]("/Res/sets", "INV", true, true);
      Module["FS_createPath"]("/Res/sets", "ISD", true, true);
      Module["FS_createPath"]("/Res/sets", "IVG", true, true);
      Module["FS_createPath"]("/Res/sets", "J21", true, true);
      Module["FS_createPath"]("/Res/sets", "J22", true, true);
      Module["FS_createPath"]("/Res/sets", "J25", true, true);
      Module["FS_createPath"]("/Res/sets", "JMP", true, true);
      Module["FS_createPath"]("/Res/sets", "JOU", true, true);
      Module["FS_createPath"]("/Res/sets", "JUD", true, true);
      Module["FS_createPath"]("/Res/sets", "JVC", true, true);
      Module["FS_createPath"]("/Res/sets", "JVV", true, true);
      Module["FS_createPath"]("/Res/sets", "KHC", true, true);
      Module["FS_createPath"]("/Res/sets", "KHM", true, true);
      Module["FS_createPath"]("/Res/sets", "KLD", true, true);
      Module["FS_createPath"]("/Res/sets", "KLR", true, true);
      Module["FS_createPath"]("/Res/sets", "KTK", true, true);
      Module["FS_createPath"]("/Res/sets", "KVD", true, true);
      Module["FS_createPath"]("/Res/sets", "LCC", true, true);
      Module["FS_createPath"]("/Res/sets", "LCI", true, true);
      Module["FS_createPath"]("/Res/sets", "LEA", true, true);
      Module["FS_createPath"]("/Res/sets", "LEB", true, true);
      Module["FS_createPath"]("/Res/sets", "LEG", true, true);
      Module["FS_createPath"]("/Res/sets", "LGN", true, true);
      Module["FS_createPath"]("/Res/sets", "LRW", true, true);
      Module["FS_createPath"]("/Res/sets", "LTC", true, true);
      Module["FS_createPath"]("/Res/sets", "LTR", true, true);
      Module["FS_createPath"]("/Res/sets", "M10", true, true);
      Module["FS_createPath"]("/Res/sets", "M11", true, true);
      Module["FS_createPath"]("/Res/sets", "M12", true, true);
      Module["FS_createPath"]("/Res/sets", "M13", true, true);
      Module["FS_createPath"]("/Res/sets", "M14", true, true);
      Module["FS_createPath"]("/Res/sets", "M15", true, true);
      Module["FS_createPath"]("/Res/sets", "M19", true, true);
      Module["FS_createPath"]("/Res/sets", "M20", true, true);
      Module["FS_createPath"]("/Res/sets", "M21", true, true);
      Module["FS_createPath"]("/Res/sets", "M3C", true, true);
      Module["FS_createPath"]("/Res/sets", "MAT", true, true);
      Module["FS_createPath"]("/Res/sets", "MB1", true, true);
      Module["FS_createPath"]("/Res/sets", "MBS", true, true);
      Module["FS_createPath"]("/Res/sets", "MD1", true, true);
      Module["FS_createPath"]("/Res/sets", "ME1", true, true);
      Module["FS_createPath"]("/Res/sets", "ME2", true, true);
      Module["FS_createPath"]("/Res/sets", "ME3", true, true);
      Module["FS_createPath"]("/Res/sets", "ME4", true, true);
      Module["FS_createPath"]("/Res/sets", "MED", true, true);
      Module["FS_createPath"]("/Res/sets", "MH1", true, true);
      Module["FS_createPath"]("/Res/sets", "MH2", true, true);
      Module["FS_createPath"]("/Res/sets", "MH3", true, true);
      Module["FS_createPath"]("/Res/sets", "MIC", true, true);
      Module["FS_createPath"]("/Res/sets", "MID", true, true);
      Module["FS_createPath"]("/Res/sets", "MIR", true, true);
      Module["FS_createPath"]("/Res/sets", "MKC", true, true);
      Module["FS_createPath"]("/Res/sets", "MKM", true, true);
      Module["FS_createPath"]("/Res/sets", "MM2", true, true);
      Module["FS_createPath"]("/Res/sets", "MM3", true, true);
      Module["FS_createPath"]("/Res/sets", "MMA", true, true);
      Module["FS_createPath"]("/Res/sets", "MOC", true, true);
      Module["FS_createPath"]("/Res/sets", "MOM", true, true);
      Module["FS_createPath"]("/Res/sets", "MOR", true, true);
      Module["FS_createPath"]("/Res/sets", "MP2", true, true);
      Module["FS_createPath"]("/Res/sets", "MPS", true, true);
      Module["FS_createPath"]("/Res/sets", "MRD", true, true);
      Module["FS_createPath"]("/Res/sets", "MRQ", true, true);
      Module["FS_createPath"]("/Res/sets", "MUL", true, true);
      Module["FS_createPath"]("/Res/sets", "NCC", true, true);
      Module["FS_createPath"]("/Res/sets", "NEC", true, true);
      Module["FS_createPath"]("/Res/sets", "NEO", true, true);
      Module["FS_createPath"]("/Res/sets", "NMS", true, true);
      Module["FS_createPath"]("/Res/sets", "NPH", true, true);
      Module["FS_createPath"]("/Res/sets", "ODY", true, true);
      Module["FS_createPath"]("/Res/sets", "OGW", true, true);
      Module["FS_createPath"]("/Res/sets", "ONC", true, true);
      Module["FS_createPath"]("/Res/sets", "ONE", true, true);
      Module["FS_createPath"]("/Res/sets", "ONS", true, true);
      Module["FS_createPath"]("/Res/sets", "ORI", true, true);
      Module["FS_createPath"]("/Res/sets", "OTC", true, true);
      Module["FS_createPath"]("/Res/sets", "OTJ", true, true);
      Module["FS_createPath"]("/Res/sets", "OTP", true, true);
      Module["FS_createPath"]("/Res/sets", "P02", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL00", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL01", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL02", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL03", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL04", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL05", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL06", true, true);
      Module["FS_createPath"]("/Res/sets", "PAL99", true, true);
      Module["FS_createPath"]("/Res/sets", "PARL", true, true);
      Module["FS_createPath"]("/Res/sets", "PC2", true, true);
      Module["FS_createPath"]("/Res/sets", "PCA", true, true);
      Module["FS_createPath"]("/Res/sets", "PCY", true, true);
      Module["FS_createPath"]("/Res/sets", "PD2", true, true);
      Module["FS_createPath"]("/Res/sets", "PD3", true, true);
      Module["FS_createPath"]("/Res/sets", "PDP10", true, true);
      Module["FS_createPath"]("/Res/sets", "PDP11", true, true);
      Module["FS_createPath"]("/Res/sets", "PDP12", true, true);
      Module["FS_createPath"]("/Res/sets", "PDP13", true, true);
      Module["FS_createPath"]("/Res/sets", "PDP14", true, true);
      Module["FS_createPath"]("/Res/sets", "PDS", true, true);
      Module["FS_createPath"]("/Res/sets", "PGRU", true, true);
      Module["FS_createPath"]("/Res/sets", "PHPR", true, true);
      Module["FS_createPath"]("/Res/sets", "PI13", true, true);
      Module["FS_createPath"]("/Res/sets", "PI14", true, true);
      Module["FS_createPath"]("/Res/sets", "PIDW", true, true);
      Module["FS_createPath"]("/Res/sets", "PLC", true, true);
      Module["FS_createPath"]("/Res/sets", "PLG21", true, true);
      Module["FS_createPath"]("/Res/sets", "PLIST", true, true);
      Module["FS_createPath"]("/Res/sets", "PLS", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS06", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS07", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS08", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS09", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS10", true, true);
      Module["FS_createPath"]("/Res/sets", "PMPS11", true, true);
      Module["FS_createPath"]("/Res/sets", "POR", true, true);
      Module["FS_createPath"]("/Res/sets", "PRM", true, true);
      Module["FS_createPath"]("/Res/sets", "PS11", true, true);
      Module["FS_createPath"]("/Res/sets", "PSAL", true, true);
      Module["FS_createPath"]("/Res/sets", "PTK", true, true);
      Module["FS_createPath"]("/Res/sets", "PUMA", true, true);
      Module["FS_createPath"]("/Res/sets", "PVC", true, true);
      Module["FS_createPath"]("/Res/sets", "PZ1", true, true);
      Module["FS_createPath"]("/Res/sets", "PZ2", true, true);
      Module["FS_createPath"]("/Res/sets", "Q06", true, true);
      Module["FS_createPath"]("/Res/sets", "RAV", true, true);
      Module["FS_createPath"]("/Res/sets", "REX", true, true);
      Module["FS_createPath"]("/Res/sets", "RIX", true, true);
      Module["FS_createPath"]("/Res/sets", "RNA", true, true);
      Module["FS_createPath"]("/Res/sets", "ROE", true, true);
      Module["FS_createPath"]("/Res/sets", "RTR", true, true);
      Module["FS_createPath"]("/Res/sets", "RV", true, true);
      Module["FS_createPath"]("/Res/sets", "RVR", true, true);
      Module["FS_createPath"]("/Res/sets", "S00", true, true);
      Module["FS_createPath"]("/Res/sets", "S99", true, true);
      Module["FS_createPath"]("/Res/sets", "SCG", true, true);
      Module["FS_createPath"]("/Res/sets", "SHM", true, true);
      Module["FS_createPath"]("/Res/sets", "SIR", true, true);
      Module["FS_createPath"]("/Res/sets", "SIS", true, true);
      Module["FS_createPath"]("/Res/sets", "SLD", true, true);
      Module["FS_createPath"]("/Res/sets", "SNC", true, true);
      Module["FS_createPath"]("/Res/sets", "SOI", true, true);
      Module["FS_createPath"]("/Res/sets", "SOK", true, true);
      Module["FS_createPath"]("/Res/sets", "SOM", true, true);
      Module["FS_createPath"]("/Res/sets", "SPG", true, true);
      Module["FS_createPath"]("/Res/sets", "SS1", true, true);
      Module["FS_createPath"]("/Res/sets", "SS2", true, true);
      Module["FS_createPath"]("/Res/sets", "SS3", true, true);
      Module["FS_createPath"]("/Res/sets", "STA", true, true);
      Module["FS_createPath"]("/Res/sets", "STH", true, true);
      Module["FS_createPath"]("/Res/sets", "STX", true, true);
      Module["FS_createPath"]("/Res/sets", "SVT", true, true);
      Module["FS_createPath"]("/Res/sets", "TD0", true, true);
      Module["FS_createPath"]("/Res/sets", "TD2", true, true);
      Module["FS_createPath"]("/Res/sets", "TDC", true, true);
      Module["FS_createPath"]("/Res/sets", "TDM", true, true);
      Module["FS_createPath"]("/Res/sets", "THB", true, true);
      Module["FS_createPath"]("/Res/sets", "THS", true, true);
      Module["FS_createPath"]("/Res/sets", "TMP", true, true);
      Module["FS_createPath"]("/Res/sets", "TOR", true, true);
      Module["FS_createPath"]("/Res/sets", "TPR", true, true);
      Module["FS_createPath"]("/Res/sets", "TSB", true, true);
      Module["FS_createPath"]("/Res/sets", "TSP", true, true);
      Module["FS_createPath"]("/Res/sets", "TSR", true, true);
      Module["FS_createPath"]("/Res/sets", "UDS", true, true);
      Module["FS_createPath"]("/Res/sets", "UGIN", true, true);
      Module["FS_createPath"]("/Res/sets", "UGL", true, true);
      Module["FS_createPath"]("/Res/sets", "ULG", true, true);
      Module["FS_createPath"]("/Res/sets", "UMA", true, true);
      Module["FS_createPath"]("/Res/sets", "UND", true, true);
      Module["FS_createPath"]("/Res/sets", "UNH", true, true);
      Module["FS_createPath"]("/Res/sets", "USG", true, true);
      Module["FS_createPath"]("/Res/sets", "UST", true, true);
      Module["FS_createPath"]("/Res/sets", "V12", true, true);
      Module["FS_createPath"]("/Res/sets", "V13", true, true);
      Module["FS_createPath"]("/Res/sets", "V14", true, true);
      Module["FS_createPath"]("/Res/sets", "V15", true, true);
      Module["FS_createPath"]("/Res/sets", "V16", true, true);
      Module["FS_createPath"]("/Res/sets", "V17", true, true);
      Module["FS_createPath"]("/Res/sets", "VIS", true, true);
      Module["FS_createPath"]("/Res/sets", "VMA", true, true);
      Module["FS_createPath"]("/Res/sets", "VOC", true, true);
      Module["FS_createPath"]("/Res/sets", "VOW", true, true);
      Module["FS_createPath"]("/Res/sets", "VVK", true, true);
      Module["FS_createPath"]("/Res/sets", "W16", true, true);
      Module["FS_createPath"]("/Res/sets", "W17", true, true);
      Module["FS_createPath"]("/Res/sets", "WAR", true, true);
      Module["FS_createPath"]("/Res/sets", "WOC", true, true);
      Module["FS_createPath"]("/Res/sets", "WOE", true, true);
      Module["FS_createPath"]("/Res/sets", "WOT", true, true);
      Module["FS_createPath"]("/Res/sets", "WTH", true, true);
      Module["FS_createPath"]("/Res/sets", "WWK", true, true);
      Module["FS_createPath"]("/Res/sets", "XLN", true, true);
      Module["FS_createPath"]("/Res/sets", "YMID", true, true);
      Module["FS_createPath"]("/Res/sets", "ZEN", true, true);
      Module["FS_createPath"]("/Res/sets", "ZNC", true, true);
      Module["FS_createPath"]("/Res/sets", "ZNE", true, true);
      Module["FS_createPath"]("/Res/sets", "ZNR", true, true);
      Module["FS_createPath"]("/Res/sets", "ZVE", true, true);
      Module["FS_createPath"]("/Res/sets", "primitives", true, true);
      Module["FS_createPath"]("/Res", "settings", true, true);
      Module["FS_createPath"]("/Res", "sound", true, true);
      Module["FS_createPath"]("/Res/sound", "sfx", true, true);
      Module["FS_createPath"]("/Res", "test", true, true);
      Module["FS_createPath"]("/Res/test", "ai", true, true);
      Module["FS_createPath"]("/Res/test", "bugs", true, true);
      Module["FS_createPath"]("/Res/test", "generic", true, true);
      Module["FS_createPath"]("/Res/test", "manual", true, true);
      Module["FS_createPath"]("/Res/test", "momir", true, true);
      Module["FS_createPath"]("/Res/test", "wontfix", true, true);
      Module["FS_createPath"]("/Res", "themes", true, true);
      async function processPackageData(arrayBuffer) {
        assert(arrayBuffer, "Loading data file failed.");
        assert(arrayBuffer.constructor.name === ArrayBuffer.name, "bad input to processPackageData " + arrayBuffer.constructor.name);
        var byteArray = new Uint8Array(arrayBuffer);
        var curr;
        // Reuse the bytearray from the XHR as the source for file reads.
        for (var file of metadata["files"]) {
          var name = file["filename"];
          var data = byteArray.subarray(file["start"], file["end"]);
          // canOwn this data in the filesystem, it is a slice into the heap that will never change
          Module["FS_createDataFile"](name, null, data, true, true, true);
        }
        Module["removeRunDependency"]("datafile_C:/Users/Admin/Dev/wagic-wasm/dist/wagic.data");
      }
      Module["addRunDependency"]("datafile_C:/Users/Admin/Dev/wagic-wasm/dist/wagic.data");
      if (!Module["preloadResults"]) Module["preloadResults"] = {};
      Module["preloadResults"][PACKAGE_NAME] = {
        fromCache: false
      };
      if (!fetched) {
        fetched = await fetchPromise;
      }
      await processPackageData(fetched);
    }
    // Detect whether the module JS file has already been loaded.
    if (Module["FS_createPath"]) {
      runWithFS(Module);
    } else {
      if (!Module["preRun"]) Module["preRun"] = [];
      Module["preRun"].push(runWithFS);
    }
  }
  loadPackage({
    "files": [ {
      "filename": "/Res/LICENSE",
      "start": 0,
      "end": 1213
    }, {
      "filename": "/Res/ai/baka/avatars/README.txt",
      "start": 1213,
      "end": 1461
    }, {
      "filename": "/Res/ai/baka/avatars/baka.jpg",
      "start": 1461,
      "end": 2854
    }, {
      "filename": "/Res/ai/baka/deck1.txt",
      "start": 2854,
      "end": 3676
    }, {
      "filename": "/Res/ai/baka/deck10.txt",
      "start": 3676,
      "end": 4283
    }, {
      "filename": "/Res/ai/baka/deck100.txt",
      "start": 4283,
      "end": 4960
    }, {
      "filename": "/Res/ai/baka/deck101.txt",
      "start": 4960,
      "end": 5567
    }, {
      "filename": "/Res/ai/baka/deck102.txt",
      "start": 5567,
      "end": 7742
    }, {
      "filename": "/Res/ai/baka/deck103.txt",
      "start": 7742,
      "end": 8440
    }, {
      "filename": "/Res/ai/baka/deck104.txt",
      "start": 8440,
      "end": 9500
    }, {
      "filename": "/Res/ai/baka/deck105.txt",
      "start": 9500,
      "end": 10141
    }, {
      "filename": "/Res/ai/baka/deck106.txt",
      "start": 10141,
      "end": 10763
    }, {
      "filename": "/Res/ai/baka/deck107.txt",
      "start": 10763,
      "end": 11399
    }, {
      "filename": "/Res/ai/baka/deck108.txt",
      "start": 11399,
      "end": 12238
    }, {
      "filename": "/Res/ai/baka/deck109.txt",
      "start": 12238,
      "end": 12951
    }, {
      "filename": "/Res/ai/baka/deck11.txt",
      "start": 12951,
      "end": 13536
    }, {
      "filename": "/Res/ai/baka/deck110.txt",
      "start": 13536,
      "end": 14219
    }, {
      "filename": "/Res/ai/baka/deck111.txt",
      "start": 14219,
      "end": 14785
    }, {
      "filename": "/Res/ai/baka/deck112.txt",
      "start": 14785,
      "end": 15376
    }, {
      "filename": "/Res/ai/baka/deck113.txt",
      "start": 15376,
      "end": 16169
    }, {
      "filename": "/Res/ai/baka/deck114.txt",
      "start": 16169,
      "end": 16921
    }, {
      "filename": "/Res/ai/baka/deck115.txt",
      "start": 16921,
      "end": 17506
    }, {
      "filename": "/Res/ai/baka/deck116.txt",
      "start": 17506,
      "end": 18385
    }, {
      "filename": "/Res/ai/baka/deck117.txt",
      "start": 18385,
      "end": 19433
    }, {
      "filename": "/Res/ai/baka/deck118.txt",
      "start": 19433,
      "end": 20302
    }, {
      "filename": "/Res/ai/baka/deck119.txt",
      "start": 20302,
      "end": 21446
    }, {
      "filename": "/Res/ai/baka/deck12.txt",
      "start": 21446,
      "end": 22085
    }, {
      "filename": "/Res/ai/baka/deck120.txt",
      "start": 22085,
      "end": 22775
    }, {
      "filename": "/Res/ai/baka/deck121.txt",
      "start": 22775,
      "end": 23588
    }, {
      "filename": "/Res/ai/baka/deck122.txt",
      "start": 23588,
      "end": 24149
    }, {
      "filename": "/Res/ai/baka/deck123.txt",
      "start": 24149,
      "end": 26392
    }, {
      "filename": "/Res/ai/baka/deck124.txt",
      "start": 26392,
      "end": 27946
    }, {
      "filename": "/Res/ai/baka/deck125.txt",
      "start": 27946,
      "end": 28877
    }, {
      "filename": "/Res/ai/baka/deck126.txt",
      "start": 28877,
      "end": 30106
    }, {
      "filename": "/Res/ai/baka/deck127.txt",
      "start": 30106,
      "end": 30846
    }, {
      "filename": "/Res/ai/baka/deck128.txt",
      "start": 30846,
      "end": 32188
    }, {
      "filename": "/Res/ai/baka/deck129.txt",
      "start": 32188,
      "end": 34147
    }, {
      "filename": "/Res/ai/baka/deck13.txt",
      "start": 34147,
      "end": 34705
    }, {
      "filename": "/Res/ai/baka/deck130.txt",
      "start": 34705,
      "end": 35092
    }, {
      "filename": "/Res/ai/baka/deck131.txt",
      "start": 35092,
      "end": 35566
    }, {
      "filename": "/Res/ai/baka/deck132.txt",
      "start": 35566,
      "end": 35984
    }, {
      "filename": "/Res/ai/baka/deck133.txt",
      "start": 35984,
      "end": 36740
    }, {
      "filename": "/Res/ai/baka/deck134.txt",
      "start": 36740,
      "end": 37609
    }, {
      "filename": "/Res/ai/baka/deck135.txt",
      "start": 37609,
      "end": 38360
    }, {
      "filename": "/Res/ai/baka/deck136.txt",
      "start": 38360,
      "end": 39125
    }, {
      "filename": "/Res/ai/baka/deck137.txt",
      "start": 39125,
      "end": 39890
    }, {
      "filename": "/Res/ai/baka/deck138.txt",
      "start": 39890,
      "end": 42639
    }, {
      "filename": "/Res/ai/baka/deck139.txt",
      "start": 42639,
      "end": 43299
    }, {
      "filename": "/Res/ai/baka/deck14.txt",
      "start": 43299,
      "end": 43925
    }, {
      "filename": "/Res/ai/baka/deck140.txt",
      "start": 43925,
      "end": 45074
    }, {
      "filename": "/Res/ai/baka/deck141.txt",
      "start": 45074,
      "end": 46609
    }, {
      "filename": "/Res/ai/baka/deck142.txt",
      "start": 46609,
      "end": 49451
    }, {
      "filename": "/Res/ai/baka/deck143.txt",
      "start": 49451,
      "end": 50151
    }, {
      "filename": "/Res/ai/baka/deck144.txt",
      "start": 50151,
      "end": 50892
    }, {
      "filename": "/Res/ai/baka/deck145.txt",
      "start": 50892,
      "end": 51602
    }, {
      "filename": "/Res/ai/baka/deck146.txt",
      "start": 51602,
      "end": 52389
    }, {
      "filename": "/Res/ai/baka/deck147.txt",
      "start": 52389,
      "end": 53117
    }, {
      "filename": "/Res/ai/baka/deck148.txt",
      "start": 53117,
      "end": 53722
    }, {
      "filename": "/Res/ai/baka/deck149.txt",
      "start": 53722,
      "end": 54500
    }, {
      "filename": "/Res/ai/baka/deck15.txt",
      "start": 54500,
      "end": 55568
    }, {
      "filename": "/Res/ai/baka/deck150.txt",
      "start": 55568,
      "end": 56964
    }, {
      "filename": "/Res/ai/baka/deck151.txt",
      "start": 56964,
      "end": 59490
    }, {
      "filename": "/Res/ai/baka/deck152.txt",
      "start": 59490,
      "end": 60220
    }, {
      "filename": "/Res/ai/baka/deck153.txt",
      "start": 60220,
      "end": 62636
    }, {
      "filename": "/Res/ai/baka/deck154.txt",
      "start": 62636,
      "end": 63651
    }, {
      "filename": "/Res/ai/baka/deck155.txt",
      "start": 63651,
      "end": 66265
    }, {
      "filename": "/Res/ai/baka/deck156.txt",
      "start": 66265,
      "end": 68549
    }, {
      "filename": "/Res/ai/baka/deck157.txt",
      "start": 68549,
      "end": 69528
    }, {
      "filename": "/Res/ai/baka/deck158.txt",
      "start": 69528,
      "end": 70245
    }, {
      "filename": "/Res/ai/baka/deck159.txt",
      "start": 70245,
      "end": 72776
    }, {
      "filename": "/Res/ai/baka/deck16.txt",
      "start": 72776,
      "end": 75091
    }, {
      "filename": "/Res/ai/baka/deck160.txt",
      "start": 75091,
      "end": 77624
    }, {
      "filename": "/Res/ai/baka/deck161.txt",
      "start": 77624,
      "end": 79959
    }, {
      "filename": "/Res/ai/baka/deck162.txt",
      "start": 79959,
      "end": 80634
    }, {
      "filename": "/Res/ai/baka/deck163.txt",
      "start": 80634,
      "end": 81753
    }, {
      "filename": "/Res/ai/baka/deck164.txt",
      "start": 81753,
      "end": 82596
    }, {
      "filename": "/Res/ai/baka/deck17.txt",
      "start": 82596,
      "end": 83197
    }, {
      "filename": "/Res/ai/baka/deck18.txt",
      "start": 83197,
      "end": 83753
    }, {
      "filename": "/Res/ai/baka/deck19.txt",
      "start": 83753,
      "end": 84359
    }, {
      "filename": "/Res/ai/baka/deck2.txt",
      "start": 84359,
      "end": 85185
    }, {
      "filename": "/Res/ai/baka/deck20.txt",
      "start": 85185,
      "end": 85796
    }, {
      "filename": "/Res/ai/baka/deck21.txt",
      "start": 85796,
      "end": 86473
    }, {
      "filename": "/Res/ai/baka/deck22.txt",
      "start": 86473,
      "end": 87146
    }, {
      "filename": "/Res/ai/baka/deck23.txt",
      "start": 87146,
      "end": 87866
    }, {
      "filename": "/Res/ai/baka/deck24.txt",
      "start": 87866,
      "end": 88487
    }, {
      "filename": "/Res/ai/baka/deck25.txt",
      "start": 88487,
      "end": 89233
    }, {
      "filename": "/Res/ai/baka/deck26.txt",
      "start": 89233,
      "end": 91513
    }, {
      "filename": "/Res/ai/baka/deck27.txt",
      "start": 91513,
      "end": 92192
    }, {
      "filename": "/Res/ai/baka/deck28.txt",
      "start": 92192,
      "end": 92863
    }, {
      "filename": "/Res/ai/baka/deck29.txt",
      "start": 92863,
      "end": 93419
    }, {
      "filename": "/Res/ai/baka/deck3.txt",
      "start": 93419,
      "end": 94162
    }, {
      "filename": "/Res/ai/baka/deck30.txt",
      "start": 94162,
      "end": 95050
    }, {
      "filename": "/Res/ai/baka/deck31.txt",
      "start": 95050,
      "end": 95742
    }, {
      "filename": "/Res/ai/baka/deck32.txt",
      "start": 95742,
      "end": 96353
    }, {
      "filename": "/Res/ai/baka/deck33.txt",
      "start": 96353,
      "end": 96805
    }, {
      "filename": "/Res/ai/baka/deck34.txt",
      "start": 96805,
      "end": 99269
    }, {
      "filename": "/Res/ai/baka/deck35.txt",
      "start": 99269,
      "end": 99851
    }, {
      "filename": "/Res/ai/baka/deck36.txt",
      "start": 99851,
      "end": 100598
    }, {
      "filename": "/Res/ai/baka/deck37.txt",
      "start": 100598,
      "end": 101671
    }, {
      "filename": "/Res/ai/baka/deck38.txt",
      "start": 101671,
      "end": 102499
    }, {
      "filename": "/Res/ai/baka/deck39.txt",
      "start": 102499,
      "end": 103082
    }, {
      "filename": "/Res/ai/baka/deck4.txt",
      "start": 103082,
      "end": 103899
    }, {
      "filename": "/Res/ai/baka/deck40.txt",
      "start": 103899,
      "end": 104482
    }, {
      "filename": "/Res/ai/baka/deck41.txt",
      "start": 104482,
      "end": 105259
    }, {
      "filename": "/Res/ai/baka/deck42.txt",
      "start": 105259,
      "end": 106072
    }, {
      "filename": "/Res/ai/baka/deck43.txt",
      "start": 106072,
      "end": 106706
    }, {
      "filename": "/Res/ai/baka/deck44.txt",
      "start": 106706,
      "end": 107622
    }, {
      "filename": "/Res/ai/baka/deck45.txt",
      "start": 107622,
      "end": 108362
    }, {
      "filename": "/Res/ai/baka/deck46.txt",
      "start": 108362,
      "end": 110999
    }, {
      "filename": "/Res/ai/baka/deck47.txt",
      "start": 110999,
      "end": 111613
    }, {
      "filename": "/Res/ai/baka/deck48.txt",
      "start": 111613,
      "end": 112155
    }, {
      "filename": "/Res/ai/baka/deck49.txt",
      "start": 112155,
      "end": 112709
    }, {
      "filename": "/Res/ai/baka/deck5.txt",
      "start": 112709,
      "end": 113508
    }, {
      "filename": "/Res/ai/baka/deck50.txt",
      "start": 113508,
      "end": 114534
    }, {
      "filename": "/Res/ai/baka/deck51.txt",
      "start": 114534,
      "end": 115079
    }, {
      "filename": "/Res/ai/baka/deck52.txt",
      "start": 115079,
      "end": 115872
    }, {
      "filename": "/Res/ai/baka/deck53.txt",
      "start": 115872,
      "end": 116604
    }, {
      "filename": "/Res/ai/baka/deck54.txt",
      "start": 116604,
      "end": 117649
    }, {
      "filename": "/Res/ai/baka/deck55.txt",
      "start": 117649,
      "end": 120171
    }, {
      "filename": "/Res/ai/baka/deck56.txt",
      "start": 120171,
      "end": 120839
    }, {
      "filename": "/Res/ai/baka/deck57.txt",
      "start": 120839,
      "end": 121428
    }, {
      "filename": "/Res/ai/baka/deck58.txt",
      "start": 121428,
      "end": 121943
    }, {
      "filename": "/Res/ai/baka/deck59.txt",
      "start": 121943,
      "end": 122878
    }, {
      "filename": "/Res/ai/baka/deck6.txt",
      "start": 122878,
      "end": 123859
    }, {
      "filename": "/Res/ai/baka/deck60.txt",
      "start": 123859,
      "end": 124520
    }, {
      "filename": "/Res/ai/baka/deck61.txt",
      "start": 124520,
      "end": 125042
    }, {
      "filename": "/Res/ai/baka/deck62.txt",
      "start": 125042,
      "end": 125642
    }, {
      "filename": "/Res/ai/baka/deck63.txt",
      "start": 125642,
      "end": 126328
    }, {
      "filename": "/Res/ai/baka/deck64.txt",
      "start": 126328,
      "end": 126897
    }, {
      "filename": "/Res/ai/baka/deck65.txt",
      "start": 126897,
      "end": 127469
    }, {
      "filename": "/Res/ai/baka/deck66.txt",
      "start": 127469,
      "end": 128287
    }, {
      "filename": "/Res/ai/baka/deck67.txt",
      "start": 128287,
      "end": 128895
    }, {
      "filename": "/Res/ai/baka/deck68.txt",
      "start": 128895,
      "end": 131122
    }, {
      "filename": "/Res/ai/baka/deck69.txt",
      "start": 131122,
      "end": 131724
    }, {
      "filename": "/Res/ai/baka/deck7.txt",
      "start": 131724,
      "end": 132591
    }, {
      "filename": "/Res/ai/baka/deck70.txt",
      "start": 132591,
      "end": 133341
    }, {
      "filename": "/Res/ai/baka/deck71.txt",
      "start": 133341,
      "end": 133869
    }, {
      "filename": "/Res/ai/baka/deck72.txt",
      "start": 133869,
      "end": 134300
    }, {
      "filename": "/Res/ai/baka/deck73.txt",
      "start": 134300,
      "end": 135024
    }, {
      "filename": "/Res/ai/baka/deck74.txt",
      "start": 135024,
      "end": 135789
    }, {
      "filename": "/Res/ai/baka/deck75.txt",
      "start": 135789,
      "end": 136423
    }, {
      "filename": "/Res/ai/baka/deck76.txt",
      "start": 136423,
      "end": 137204
    }, {
      "filename": "/Res/ai/baka/deck77.txt",
      "start": 137204,
      "end": 137995
    }, {
      "filename": "/Res/ai/baka/deck78.txt",
      "start": 137995,
      "end": 138607
    }, {
      "filename": "/Res/ai/baka/deck79.txt",
      "start": 138607,
      "end": 139175
    }, {
      "filename": "/Res/ai/baka/deck8.txt",
      "start": 139175,
      "end": 139842
    }, {
      "filename": "/Res/ai/baka/deck80.txt",
      "start": 139842,
      "end": 140457
    }, {
      "filename": "/Res/ai/baka/deck81.txt",
      "start": 140457,
      "end": 142815
    }, {
      "filename": "/Res/ai/baka/deck82.txt",
      "start": 142815,
      "end": 143483
    }, {
      "filename": "/Res/ai/baka/deck83.txt",
      "start": 143483,
      "end": 144088
    }, {
      "filename": "/Res/ai/baka/deck84.txt",
      "start": 144088,
      "end": 144747
    }, {
      "filename": "/Res/ai/baka/deck85.txt",
      "start": 144747,
      "end": 145302
    }, {
      "filename": "/Res/ai/baka/deck86.txt",
      "start": 145302,
      "end": 145871
    }, {
      "filename": "/Res/ai/baka/deck87.txt",
      "start": 145871,
      "end": 146545
    }, {
      "filename": "/Res/ai/baka/deck88.txt",
      "start": 146545,
      "end": 147230
    }, {
      "filename": "/Res/ai/baka/deck89.txt",
      "start": 147230,
      "end": 147817
    }, {
      "filename": "/Res/ai/baka/deck9.txt",
      "start": 147817,
      "end": 148362
    }, {
      "filename": "/Res/ai/baka/deck90.txt",
      "start": 148362,
      "end": 149043
    }, {
      "filename": "/Res/ai/baka/deck91.txt",
      "start": 149043,
      "end": 149673
    }, {
      "filename": "/Res/ai/baka/deck92.txt",
      "start": 149673,
      "end": 150606
    }, {
      "filename": "/Res/ai/baka/deck93.txt",
      "start": 150606,
      "end": 151010
    }, {
      "filename": "/Res/ai/baka/deck94.txt",
      "start": 151010,
      "end": 152161
    }, {
      "filename": "/Res/ai/baka/deck95.txt",
      "start": 152161,
      "end": 152797
    }, {
      "filename": "/Res/ai/baka/deck96.txt",
      "start": 152797,
      "end": 153324
    }, {
      "filename": "/Res/ai/baka/deck97.txt",
      "start": 153324,
      "end": 153926
    }, {
      "filename": "/Res/ai/baka/deck98.txt",
      "start": 153926,
      "end": 154625
    }, {
      "filename": "/Res/ai/baka/deck99.txt",
      "start": 154625,
      "end": 155414
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/_gfx/back_green.jpg",
      "start": 155414,
      "end": 168762
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/_gfx/shopkeeper.jpg",
      "start": 168762,
      "end": 182204
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/_gfx/willow.jpg",
      "start": 182204,
      "end": 184112
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/_sfx/siege.mp3",
      "start": 184112,
      "end": 1653970
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/attack/rules.txt",
      "start": 1653970,
      "end": 1654138
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/block/rules.txt",
      "start": 1654138,
      "end": 1654357
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/cast_spell_1/rules.txt",
      "start": 1654357,
      "end": 1654537
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/cast_spell_2/rules.txt",
      "start": 1654537,
      "end": 1654740
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/first_duel/deck.txt",
      "start": 1654740,
      "end": 1655227
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/first_duel/opponent_deck.txt",
      "start": 1655227,
      "end": 1655714
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/first_duel/rules.txt",
      "start": 1655714,
      "end": 1655751
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/story.xml",
      "start": 1655751,
      "end": 1664453
    }, {
      "filename": "/Res/campaigns/01.Where it all begins/tap_mana/rules.txt",
      "start": 1664453,
      "end": 1664659
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/1main.png",
      "start": 1664659,
      "end": 1667257
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/2main.png",
      "start": 1667257,
      "end": 1669814
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/BattleIcon.png",
      "start": 1669814,
      "end": 1671637
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/InGame.png",
      "start": 1671637,
      "end": 1831528
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/attacker.png",
      "start": 1831528,
      "end": 1834112
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/back.jpg",
      "start": 1834112,
      "end": 1843766
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/blocker.png",
      "start": 1843766,
      "end": 1846296
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/cards.png",
      "start": 1846296,
      "end": 1937486
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/circle.png",
      "start": 1937486,
      "end": 1938227
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/cleanup.png",
      "start": 1938227,
      "end": 1940788
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/combat_begin.png",
      "start": 1940788,
      "end": 1943426
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/combat_end.png",
      "start": 1943426,
      "end": 1945982
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/cross.png",
      "start": 1945982,
      "end": 1946707
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/damage.png",
      "start": 1946707,
      "end": 1949224
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/deck.png",
      "start": 1949224,
      "end": 1950796
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/draw.png",
      "start": 1950796,
      "end": 1953406
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/end.png",
      "start": 1953406,
      "end": 1955906
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/iconspsp.png",
      "start": 1955906,
      "end": 1982525
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/phasebar.png",
      "start": 1982525,
      "end": 2004923
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/untap.png",
      "start": 2004923,
      "end": 2007427
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/upkeep.png",
      "start": 2007427,
      "end": 2010027
    }, {
      "filename": "/Res/campaigns/Game Manual/_gfx/zones.jpg",
      "start": 2010027,
      "end": 2019084
    }, {
      "filename": "/Res/campaigns/Game Manual/attack/rules.txt",
      "start": 2019084,
      "end": 2019252
    }, {
      "filename": "/Res/campaigns/Game Manual/block/rules.txt",
      "start": 2019252,
      "end": 2019471
    }, {
      "filename": "/Res/campaigns/Game Manual/cast_spell_1/rules.txt",
      "start": 2019471,
      "end": 2019651
    }, {
      "filename": "/Res/campaigns/Game Manual/cast_spell_2/rules.txt",
      "start": 2019651,
      "end": 2019854
    }, {
      "filename": "/Res/campaigns/Game Manual/interrupt/rules.txt",
      "start": 2019854,
      "end": 2020107
    }, {
      "filename": "/Res/campaigns/Game Manual/play_land/rules.txt",
      "start": 2020107,
      "end": 2020323
    }, {
      "filename": "/Res/campaigns/Game Manual/play_target/rules.txt",
      "start": 2020323,
      "end": 2020598
    }, {
      "filename": "/Res/campaigns/Game Manual/story.xml",
      "start": 2020598,
      "end": 2035869
    }, {
      "filename": "/Res/campaigns/Game Manual/tap_mana/rules.txt",
      "start": 2035869,
      "end": 2036018
    }, {
      "filename": "/Res/campaigns/README.txt",
      "start": 2036018,
      "end": 2038104
    }, {
      "filename": "/Res/createResourceZip.py",
      "start": 2038104,
      "end": 2042338
    }, {
      "filename": "/Res/graphics/BattleIcon.png",
      "start": 2042338,
      "end": 2044161
    }, {
      "filename": "/Res/graphics/DeckEditorMenuBackdrop.png",
      "start": 2044161,
      "end": 2099066
    }, {
      "filename": "/Res/graphics/DeckMenuBackdrop.png",
      "start": 2099066,
      "end": 2633794
    }, {
      "filename": "/Res/graphics/DefenderIcon.png",
      "start": 2633794,
      "end": 2635523
    }, {
      "filename": "/Res/graphics/Ok.png",
      "start": 2635523,
      "end": 2637995
    }, {
      "filename": "/Res/graphics/ai_unlocked.png",
      "start": 2637995,
      "end": 2669710
    }, {
      "filename": "/Res/graphics/alphabeta.png",
      "start": 2669710,
      "end": 2689217
    }, {
      "filename": "/Res/graphics/avatar.jpg",
      "start": 2689217,
      "end": 2692014
    }, {
      "filename": "/Res/graphics/avatar1.jpg",
      "start": 2692014,
      "end": 2699704
    }, {
      "filename": "/Res/graphics/avatar10.jpg",
      "start": 2699704,
      "end": 2701141
    }, {
      "filename": "/Res/graphics/avatar100.jpg",
      "start": 2701141,
      "end": 2702916
    }, {
      "filename": "/Res/graphics/avatar101.jpg",
      "start": 2702916,
      "end": 2710606
    }, {
      "filename": "/Res/graphics/avatar102.jpg",
      "start": 2710606,
      "end": 2712300
    }, {
      "filename": "/Res/graphics/avatar103.jpg",
      "start": 2712300,
      "end": 2713813
    }, {
      "filename": "/Res/graphics/avatar104.jpg",
      "start": 2713813,
      "end": 2715609
    }, {
      "filename": "/Res/graphics/avatar105.jpg",
      "start": 2715609,
      "end": 2717344
    }, {
      "filename": "/Res/graphics/avatar106.jpg",
      "start": 2717344,
      "end": 2718905
    }, {
      "filename": "/Res/graphics/avatar107.jpg",
      "start": 2718905,
      "end": 2720781
    }, {
      "filename": "/Res/graphics/avatar108.jpg",
      "start": 2720781,
      "end": 2722322
    }, {
      "filename": "/Res/graphics/avatar109.jpg",
      "start": 2722322,
      "end": 2723595
    }, {
      "filename": "/Res/graphics/avatar11.jpg",
      "start": 2723595,
      "end": 2725364
    }, {
      "filename": "/Res/graphics/avatar110.jpg",
      "start": 2725364,
      "end": 2726801
    }, {
      "filename": "/Res/graphics/avatar111.jpg",
      "start": 2726801,
      "end": 2728570
    }, {
      "filename": "/Res/graphics/avatar112.jpg",
      "start": 2728570,
      "end": 2730307
    }, {
      "filename": "/Res/graphics/avatar113.jpg",
      "start": 2730307,
      "end": 2732001
    }, {
      "filename": "/Res/graphics/avatar114.jpg",
      "start": 2732001,
      "end": 2734154
    }, {
      "filename": "/Res/graphics/avatar115.jpg",
      "start": 2734154,
      "end": 2735894
    }, {
      "filename": "/Res/graphics/avatar116.jpg",
      "start": 2735894,
      "end": 2737383
    }, {
      "filename": "/Res/graphics/avatar117.jpg",
      "start": 2737383,
      "end": 2738944
    }, {
      "filename": "/Res/graphics/avatar118.jpg",
      "start": 2738944,
      "end": 2740797
    }, {
      "filename": "/Res/graphics/avatar119.jpg",
      "start": 2740797,
      "end": 2742594
    }, {
      "filename": "/Res/graphics/avatar12.jpg",
      "start": 2742594,
      "end": 2744331
    }, {
      "filename": "/Res/graphics/avatar120.jpg",
      "start": 2744331,
      "end": 2745768
    }, {
      "filename": "/Res/graphics/avatar121.jpg",
      "start": 2745768,
      "end": 2747528
    }, {
      "filename": "/Res/graphics/avatar122.jpg",
      "start": 2747528,
      "end": 2754589
    }, {
      "filename": "/Res/graphics/avatar123.jpg",
      "start": 2754589,
      "end": 2756497
    }, {
      "filename": "/Res/graphics/avatar124.jpg",
      "start": 2756497,
      "end": 2758272
    }, {
      "filename": "/Res/graphics/avatar125.jpg",
      "start": 2758272,
      "end": 2760122
    }, {
      "filename": "/Res/graphics/avatar126.jpg",
      "start": 2760122,
      "end": 2761773
    }, {
      "filename": "/Res/graphics/avatar127.jpg",
      "start": 2761773,
      "end": 2763748
    }, {
      "filename": "/Res/graphics/avatar128.jpg",
      "start": 2763748,
      "end": 2765508
    }, {
      "filename": "/Res/graphics/avatar129.jpg",
      "start": 2765508,
      "end": 2767186
    }, {
      "filename": "/Res/graphics/avatar13.jpg",
      "start": 2767186,
      "end": 2768880
    }, {
      "filename": "/Res/graphics/avatar130.jpg",
      "start": 2768880,
      "end": 2770649
    }, {
      "filename": "/Res/graphics/avatar131.jpg",
      "start": 2770649,
      "end": 2772624
    }, {
      "filename": "/Res/graphics/avatar132.jpg",
      "start": 2772624,
      "end": 2774476
    }, {
      "filename": "/Res/graphics/avatar133.jpg",
      "start": 2774476,
      "end": 2776213
    }, {
      "filename": "/Res/graphics/avatar134.jpg",
      "start": 2776213,
      "end": 2777953
    }, {
      "filename": "/Res/graphics/avatar135.jpg",
      "start": 2777953,
      "end": 2779805
    }, {
      "filename": "/Res/graphics/avatar136.jpg",
      "start": 2779805,
      "end": 2781958
    }, {
      "filename": "/Res/graphics/avatar137.jpg",
      "start": 2781958,
      "end": 2783636
    }, {
      "filename": "/Res/graphics/avatar138.jpg",
      "start": 2783636,
      "end": 2785082
    }, {
      "filename": "/Res/graphics/avatar139.jpg",
      "start": 2785082,
      "end": 2787057
    }, {
      "filename": "/Res/graphics/avatar14.jpg",
      "start": 2787057,
      "end": 2789210
    }, {
      "filename": "/Res/graphics/avatar140.jpg",
      "start": 2789210,
      "end": 2790647
    }, {
      "filename": "/Res/graphics/avatar141.jpg",
      "start": 2790647,
      "end": 2792500
    }, {
      "filename": "/Res/graphics/avatar142.jpg",
      "start": 2792500,
      "end": 2794294
    }, {
      "filename": "/Res/graphics/avatar143.jpg",
      "start": 2794294,
      "end": 2796144
    }, {
      "filename": "/Res/graphics/avatar144.jpg",
      "start": 2796144,
      "end": 2797994
    }, {
      "filename": "/Res/graphics/avatar145.jpg",
      "start": 2797994,
      "end": 2799902
    }, {
      "filename": "/Res/graphics/avatar146.jpg",
      "start": 2799902,
      "end": 2800991
    }, {
      "filename": "/Res/graphics/avatar147.jpg",
      "start": 2800991,
      "end": 2802433
    }, {
      "filename": "/Res/graphics/avatar148.jpg",
      "start": 2802433,
      "end": 2804225
    }, {
      "filename": "/Res/graphics/avatar149.jpg",
      "start": 2804225,
      "end": 2806151
    }, {
      "filename": "/Res/graphics/avatar15.jpg",
      "start": 2806151,
      "end": 2807891
    }, {
      "filename": "/Res/graphics/avatar150.jpg",
      "start": 2807891,
      "end": 2810044
    }, {
      "filename": "/Res/graphics/avatar151.jpg",
      "start": 2810044,
      "end": 2811804
    }, {
      "filename": "/Res/graphics/avatar152.jpg",
      "start": 2811804,
      "end": 2813498
    }, {
      "filename": "/Res/graphics/avatar153.jpg",
      "start": 2813498,
      "end": 2815039
    }, {
      "filename": "/Res/graphics/avatar154.jpg",
      "start": 2815039,
      "end": 2816776
    }, {
      "filename": "/Res/graphics/avatar155.jpg",
      "start": 2816776,
      "end": 2818516
    }, {
      "filename": "/Res/graphics/avatar156.jpg",
      "start": 2818516,
      "end": 2820251
    }, {
      "filename": "/Res/graphics/avatar157.jpg",
      "start": 2820251,
      "end": 2821697
    }, {
      "filename": "/Res/graphics/avatar158.jpg",
      "start": 2821697,
      "end": 2823494
    }, {
      "filename": "/Res/graphics/avatar159.jpg",
      "start": 2823494,
      "end": 2825288
    }, {
      "filename": "/Res/graphics/avatar16.jpg",
      "start": 2825288,
      "end": 2826777
    }, {
      "filename": "/Res/graphics/avatar160.jpg",
      "start": 2826777,
      "end": 2828050
    }, {
      "filename": "/Res/graphics/avatar161.jpg",
      "start": 2828050,
      "end": 2829539
    }, {
      "filename": "/Res/graphics/avatar162.jpg",
      "start": 2829539,
      "end": 2831447
    }, {
      "filename": "/Res/graphics/avatar163.jpg",
      "start": 2831447,
      "end": 2833373
    }, {
      "filename": "/Res/graphics/avatar164.jpg",
      "start": 2833373,
      "end": 2835169
    }, {
      "filename": "/Res/graphics/avatar165.jpg",
      "start": 2835169,
      "end": 2842859
    }, {
      "filename": "/Res/graphics/avatar166.jpg",
      "start": 2842859,
      "end": 2844785
    }, {
      "filename": "/Res/graphics/avatar167.jpg",
      "start": 2844785,
      "end": 2846058
    }, {
      "filename": "/Res/graphics/avatar168.jpg",
      "start": 2846058,
      "end": 2847854
    }, {
      "filename": "/Res/graphics/avatar169.jpg",
      "start": 2847854,
      "end": 2849730
    }, {
      "filename": "/Res/graphics/avatar17.jpg",
      "start": 2849730,
      "end": 2851291
    }, {
      "filename": "/Res/graphics/avatar170.jpg",
      "start": 2851291,
      "end": 2852380
    }, {
      "filename": "/Res/graphics/avatar171.jpg",
      "start": 2852380,
      "end": 2854355
    }, {
      "filename": "/Res/graphics/avatar172.jpg",
      "start": 2854355,
      "end": 2855868
    }, {
      "filename": "/Res/graphics/avatar173.jpg",
      "start": 2855868,
      "end": 2857519
    }, {
      "filename": "/Res/graphics/avatar174.jpg",
      "start": 2857519,
      "end": 2859316
    }, {
      "filename": "/Res/graphics/avatar175.jpg",
      "start": 2859316,
      "end": 2860805
    }, {
      "filename": "/Res/graphics/avatar176.jpg",
      "start": 2860805,
      "end": 2862597
    }, {
      "filename": "/Res/graphics/avatar177.jpg",
      "start": 2862597,
      "end": 2869658
    }, {
      "filename": "/Res/graphics/avatar178.jpg",
      "start": 2869658,
      "end": 2871336
    }, {
      "filename": "/Res/graphics/avatar179.jpg",
      "start": 2871336,
      "end": 2872877
    }, {
      "filename": "/Res/graphics/avatar18.jpg",
      "start": 2872877,
      "end": 2874730
    }, {
      "filename": "/Res/graphics/avatar180.jpg",
      "start": 2874730,
      "end": 2881791
    }, {
      "filename": "/Res/graphics/avatar181.jpg",
      "start": 2881791,
      "end": 2883766
    }, {
      "filename": "/Res/graphics/avatar182.jpg",
      "start": 2883766,
      "end": 2885240
    }, {
      "filename": "/Res/graphics/avatar183.jpg",
      "start": 2885240,
      "end": 2886633
    }, {
      "filename": "/Res/graphics/avatar184.jpg",
      "start": 2886633,
      "end": 2888485
    }, {
      "filename": "/Res/graphics/avatar185.jpg",
      "start": 2888485,
      "end": 2889959
    }, {
      "filename": "/Res/graphics/avatar186.jpg",
      "start": 2889959,
      "end": 2891753
    }, {
      "filename": "/Res/graphics/avatar187.jpg",
      "start": 2891753,
      "end": 2893190
    }, {
      "filename": "/Res/graphics/avatar188.jpg",
      "start": 2893190,
      "end": 2894841
    }, {
      "filename": "/Res/graphics/avatar189.jpg",
      "start": 2894841,
      "end": 2896610
    }, {
      "filename": "/Res/graphics/avatar19.jpg",
      "start": 2896610,
      "end": 2898407
    }, {
      "filename": "/Res/graphics/avatar190.jpg",
      "start": 2898407,
      "end": 2899920
    }, {
      "filename": "/Res/graphics/avatar191.jpg",
      "start": 2899920,
      "end": 2907610
    }, {
      "filename": "/Res/graphics/avatar192.jpg",
      "start": 2907610,
      "end": 2909171
    }, {
      "filename": "/Res/graphics/avatar193.jpg",
      "start": 2909171,
      "end": 2910613
    }, {
      "filename": "/Res/graphics/avatar194.jpg",
      "start": 2910613,
      "end": 2912055
    }, {
      "filename": "/Res/graphics/avatar195.jpg",
      "start": 2912055,
      "end": 2913847
    }, {
      "filename": "/Res/graphics/avatar196.jpg",
      "start": 2913847,
      "end": 2915293
    }, {
      "filename": "/Res/graphics/avatar197.jpg",
      "start": 2915293,
      "end": 2916382
    }, {
      "filename": "/Res/graphics/avatar198.jpg",
      "start": 2916382,
      "end": 2917856
    }, {
      "filename": "/Res/graphics/avatar199.jpg",
      "start": 2917856,
      "end": 2919293
    }, {
      "filename": "/Res/graphics/avatar2.jpg",
      "start": 2919293,
      "end": 2920987
    }, {
      "filename": "/Res/graphics/avatar20.jpg",
      "start": 2920987,
      "end": 2922424
    }, {
      "filename": "/Res/graphics/avatar200.jpg",
      "start": 2922424,
      "end": 2924199
    }, {
      "filename": "/Res/graphics/avatar21.jpg",
      "start": 2924199,
      "end": 2925959
    }, {
      "filename": "/Res/graphics/avatar22.jpg",
      "start": 2925959,
      "end": 2933020
    }, {
      "filename": "/Res/graphics/avatar23.jpg",
      "start": 2933020,
      "end": 2934928
    }, {
      "filename": "/Res/graphics/avatar24.jpg",
      "start": 2934928,
      "end": 2936703
    }, {
      "filename": "/Res/graphics/avatar25.jpg",
      "start": 2936703,
      "end": 2938553
    }, {
      "filename": "/Res/graphics/avatar26.jpg",
      "start": 2938553,
      "end": 2940204
    }, {
      "filename": "/Res/graphics/avatar27.jpg",
      "start": 2940204,
      "end": 2942179
    }, {
      "filename": "/Res/graphics/avatar28.jpg",
      "start": 2942179,
      "end": 2943939
    }, {
      "filename": "/Res/graphics/avatar29.jpg",
      "start": 2943939,
      "end": 2945617
    }, {
      "filename": "/Res/graphics/avatar3.jpg",
      "start": 2945617,
      "end": 2947130
    }, {
      "filename": "/Res/graphics/avatar30.jpg",
      "start": 2947130,
      "end": 2948899
    }, {
      "filename": "/Res/graphics/avatar31.jpg",
      "start": 2948899,
      "end": 2950874
    }, {
      "filename": "/Res/graphics/avatar32.jpg",
      "start": 2950874,
      "end": 2952726
    }, {
      "filename": "/Res/graphics/avatar33.jpg",
      "start": 2952726,
      "end": 2954463
    }, {
      "filename": "/Res/graphics/avatar34.jpg",
      "start": 2954463,
      "end": 2956203
    }, {
      "filename": "/Res/graphics/avatar35.jpg",
      "start": 2956203,
      "end": 2958055
    }, {
      "filename": "/Res/graphics/avatar36.jpg",
      "start": 2958055,
      "end": 2960208
    }, {
      "filename": "/Res/graphics/avatar37.jpg",
      "start": 2960208,
      "end": 2961886
    }, {
      "filename": "/Res/graphics/avatar38.jpg",
      "start": 2961886,
      "end": 2963332
    }, {
      "filename": "/Res/graphics/avatar39.jpg",
      "start": 2963332,
      "end": 2965307
    }, {
      "filename": "/Res/graphics/avatar4.jpg",
      "start": 2965307,
      "end": 2967103
    }, {
      "filename": "/Res/graphics/avatar40.jpg",
      "start": 2967103,
      "end": 2968540
    }, {
      "filename": "/Res/graphics/avatar41.jpg",
      "start": 2968540,
      "end": 2970393
    }, {
      "filename": "/Res/graphics/avatar42.jpg",
      "start": 2970393,
      "end": 2972187
    }, {
      "filename": "/Res/graphics/avatar43.jpg",
      "start": 2972187,
      "end": 2974037
    }, {
      "filename": "/Res/graphics/avatar44.jpg",
      "start": 2974037,
      "end": 2975887
    }, {
      "filename": "/Res/graphics/avatar45.jpg",
      "start": 2975887,
      "end": 2977795
    }, {
      "filename": "/Res/graphics/avatar46.jpg",
      "start": 2977795,
      "end": 2978884
    }, {
      "filename": "/Res/graphics/avatar47.jpg",
      "start": 2978884,
      "end": 2980326
    }, {
      "filename": "/Res/graphics/avatar48.jpg",
      "start": 2980326,
      "end": 2982118
    }, {
      "filename": "/Res/graphics/avatar49.jpg",
      "start": 2982118,
      "end": 2984044
    }, {
      "filename": "/Res/graphics/avatar5.jpg",
      "start": 2984044,
      "end": 2985779
    }, {
      "filename": "/Res/graphics/avatar50.jpg",
      "start": 2985779,
      "end": 2987932
    }, {
      "filename": "/Res/graphics/avatar51.jpg",
      "start": 2987932,
      "end": 2989692
    }, {
      "filename": "/Res/graphics/avatar52.jpg",
      "start": 2989692,
      "end": 2991386
    }, {
      "filename": "/Res/graphics/avatar53.jpg",
      "start": 2991386,
      "end": 2992927
    }, {
      "filename": "/Res/graphics/avatar54.jpg",
      "start": 2992927,
      "end": 2994664
    }, {
      "filename": "/Res/graphics/avatar55.jpg",
      "start": 2994664,
      "end": 2996404
    }, {
      "filename": "/Res/graphics/avatar56.jpg",
      "start": 2996404,
      "end": 2998139
    }, {
      "filename": "/Res/graphics/avatar57.jpg",
      "start": 2998139,
      "end": 2999585
    }, {
      "filename": "/Res/graphics/avatar58.jpg",
      "start": 2999585,
      "end": 3001382
    }, {
      "filename": "/Res/graphics/avatar59.jpg",
      "start": 3001382,
      "end": 3003176
    }, {
      "filename": "/Res/graphics/avatar6.jpg",
      "start": 3003176,
      "end": 3004737
    }, {
      "filename": "/Res/graphics/avatar60.jpg",
      "start": 3004737,
      "end": 3006010
    }, {
      "filename": "/Res/graphics/avatar61.jpg",
      "start": 3006010,
      "end": 3007499
    }, {
      "filename": "/Res/graphics/avatar62.jpg",
      "start": 3007499,
      "end": 3009407
    }, {
      "filename": "/Res/graphics/avatar63.jpg",
      "start": 3009407,
      "end": 3011333
    }, {
      "filename": "/Res/graphics/avatar64.jpg",
      "start": 3011333,
      "end": 3013129
    }, {
      "filename": "/Res/graphics/avatar65.jpg",
      "start": 3013129,
      "end": 3020819
    }, {
      "filename": "/Res/graphics/avatar66.jpg",
      "start": 3020819,
      "end": 3022745
    }, {
      "filename": "/Res/graphics/avatar67.jpg",
      "start": 3022745,
      "end": 3024018
    }, {
      "filename": "/Res/graphics/avatar68.jpg",
      "start": 3024018,
      "end": 3025814
    }, {
      "filename": "/Res/graphics/avatar69.jpg",
      "start": 3025814,
      "end": 3027690
    }, {
      "filename": "/Res/graphics/avatar7.jpg",
      "start": 3027690,
      "end": 3029566
    }, {
      "filename": "/Res/graphics/avatar70.jpg",
      "start": 3029566,
      "end": 3030655
    }, {
      "filename": "/Res/graphics/avatar71.jpg",
      "start": 3030655,
      "end": 3032630
    }, {
      "filename": "/Res/graphics/avatar72.jpg",
      "start": 3032630,
      "end": 3034143
    }, {
      "filename": "/Res/graphics/avatar73.jpg",
      "start": 3034143,
      "end": 3035794
    }, {
      "filename": "/Res/graphics/avatar74.jpg",
      "start": 3035794,
      "end": 3037591
    }, {
      "filename": "/Res/graphics/avatar75.jpg",
      "start": 3037591,
      "end": 3039080
    }, {
      "filename": "/Res/graphics/avatar76.jpg",
      "start": 3039080,
      "end": 3040872
    }, {
      "filename": "/Res/graphics/avatar77.jpg",
      "start": 3040872,
      "end": 3047933
    }, {
      "filename": "/Res/graphics/avatar78.jpg",
      "start": 3047933,
      "end": 3049611
    }, {
      "filename": "/Res/graphics/avatar79.jpg",
      "start": 3049611,
      "end": 3051152
    }, {
      "filename": "/Res/graphics/avatar8.jpg",
      "start": 3051152,
      "end": 3052693
    }, {
      "filename": "/Res/graphics/avatar80.jpg",
      "start": 3052693,
      "end": 3059754
    }, {
      "filename": "/Res/graphics/avatar81.jpg",
      "start": 3059754,
      "end": 3061729
    }, {
      "filename": "/Res/graphics/avatar82.jpg",
      "start": 3061729,
      "end": 3063203
    }, {
      "filename": "/Res/graphics/avatar83.jpg",
      "start": 3063203,
      "end": 3064596
    }, {
      "filename": "/Res/graphics/avatar84.jpg",
      "start": 3064596,
      "end": 3066448
    }, {
      "filename": "/Res/graphics/avatar85.jpg",
      "start": 3066448,
      "end": 3067922
    }, {
      "filename": "/Res/graphics/avatar86.jpg",
      "start": 3067922,
      "end": 3069716
    }, {
      "filename": "/Res/graphics/avatar87.jpg",
      "start": 3069716,
      "end": 3071153
    }, {
      "filename": "/Res/graphics/avatar88.jpg",
      "start": 3071153,
      "end": 3072804
    }, {
      "filename": "/Res/graphics/avatar89.jpg",
      "start": 3072804,
      "end": 3074573
    }, {
      "filename": "/Res/graphics/avatar9.jpg",
      "start": 3074573,
      "end": 3075846
    }, {
      "filename": "/Res/graphics/avatar90.jpg",
      "start": 3075846,
      "end": 3077359
    }, {
      "filename": "/Res/graphics/avatar91.jpg",
      "start": 3077359,
      "end": 3085049
    }, {
      "filename": "/Res/graphics/avatar92.jpg",
      "start": 3085049,
      "end": 3086610
    }, {
      "filename": "/Res/graphics/avatar93.jpg",
      "start": 3086610,
      "end": 3088052
    }, {
      "filename": "/Res/graphics/avatar94.jpg",
      "start": 3088052,
      "end": 3089494
    }, {
      "filename": "/Res/graphics/avatar95.jpg",
      "start": 3089494,
      "end": 3091286
    }, {
      "filename": "/Res/graphics/avatar96.jpg",
      "start": 3091286,
      "end": 3092732
    }, {
      "filename": "/Res/graphics/avatar97.jpg",
      "start": 3092732,
      "end": 3093821
    }, {
      "filename": "/Res/graphics/avatar98.jpg",
      "start": 3093821,
      "end": 3095295
    }, {
      "filename": "/Res/graphics/avatar99.jpg",
      "start": 3095295,
      "end": 3096732
    }, {
      "filename": "/Res/graphics/avatarholder.png",
      "start": 3096732,
      "end": 3105463
    }, {
      "filename": "/Res/graphics/awardback.jpg",
      "start": 3105463,
      "end": 3229830
    }, {
      "filename": "/Res/graphics/backdrop.jpg",
      "start": 3229830,
      "end": 3384218
    }, {
      "filename": "/Res/graphics/backdropframe.png",
      "start": 3384218,
      "end": 3622353
    }, {
      "filename": "/Res/graphics/bgdeckeditor.jpg",
      "start": 3622353,
      "end": 3686600
    }, {
      "filename": "/Res/graphics/blitz_unlocked.png",
      "start": 3686600,
      "end": 3700626
    }, {
      "filename": "/Res/graphics/bottom_corner.png",
      "start": 3700626,
      "end": 3700981
    }, {
      "filename": "/Res/graphics/button_shoulder.png",
      "start": 3700981,
      "end": 3718773
    }, {
      "filename": "/Res/graphics/commander_unlocked.png",
      "start": 3718773,
      "end": 3879026
    }, {
      "filename": "/Res/graphics/counters/default.png",
      "start": 3879026,
      "end": 3887528
    }, {
      "filename": "/Res/graphics/counters/quest.png",
      "start": 3887528,
      "end": 3889841
    }, {
      "filename": "/Res/graphics/eviltwin_unlocked.png",
      "start": 3889841,
      "end": 3929413
    }, {
      "filename": "/Res/graphics/f3.asc",
      "start": 3929413,
      "end": 3937541
    }, {
      "filename": "/Res/graphics/f3.dat",
      "start": 3937541,
      "end": 3939589
    }, {
      "filename": "/Res/graphics/f3.font",
      "start": 3939589,
      "end": 4950921
    }, {
      "filename": "/Res/graphics/f3.gbk",
      "start": 4950921,
      "end": 5997705
    }, {
      "filename": "/Res/graphics/f3.png",
      "start": 5997705,
      "end": 6058996
    }, {
      "filename": "/Res/graphics/fakebar.png",
      "start": 6058996,
      "end": 6064881
    }, {
      "filename": "/Res/graphics/falsegod_unlocked.png",
      "start": 6064881,
      "end": 6116344
    }, {
      "filename": "/Res/graphics/gold.png",
      "start": 6116344,
      "end": 6116554
    }, {
      "filename": "/Res/graphics/goldglow.png",
      "start": 6116554,
      "end": 6116789
    }, {
      "filename": "/Res/graphics/handback.png",
      "start": 6116789,
      "end": 6119995
    }, {
      "filename": "/Res/graphics/hermit_unlocked.png",
      "start": 6119995,
      "end": 6133146
    }, {
      "filename": "/Res/graphics/horde_unlocked.png",
      "start": 6133146,
      "end": 6184609
    }, {
      "filename": "/Res/graphics/iconcard.png",
      "start": 6184609,
      "end": 6186163
    }, {
      "filename": "/Res/graphics/iconcommandzone.png",
      "start": 6186163,
      "end": 6197885
    }, {
      "filename": "/Res/graphics/iconexile.png",
      "start": 6197885,
      "end": 6201796
    }, {
      "filename": "/Res/graphics/iconhand.png",
      "start": 6201796,
      "end": 6219604
    }, {
      "filename": "/Res/graphics/iconlibrary.png",
      "start": 6219604,
      "end": 6237007
    }, {
      "filename": "/Res/graphics/iconsideboard.png",
      "start": 6237007,
      "end": 6248729
    }, {
      "filename": "/Res/graphics/iconspsp.png",
      "start": 6248729,
      "end": 6277968
    }, {
      "filename": "/Res/graphics/jewel.png",
      "start": 6277968,
      "end": 6278114
    }, {
      "filename": "/Res/graphics/magic.asc",
      "start": 6278114,
      "end": 6286242
    }, {
      "filename": "/Res/graphics/magic.dat",
      "start": 6286242,
      "end": 6288290
    }, {
      "filename": "/Res/graphics/magic.font",
      "start": 6288290,
      "end": 7299622
    }, {
      "filename": "/Res/graphics/magic.gbk",
      "start": 7299622,
      "end": 8346406
    }, {
      "filename": "/Res/graphics/magic.png",
      "start": 8346406,
      "end": 8375253
    }, {
      "filename": "/Res/graphics/mana.psi",
      "start": 8375253,
      "end": 8375381
    }, {
      "filename": "/Res/graphics/manablack.psi",
      "start": 8375381,
      "end": 8375509
    }, {
      "filename": "/Res/graphics/manablue.psi",
      "start": 8375509,
      "end": 8375637
    }, {
      "filename": "/Res/graphics/managreen.psi",
      "start": 8375637,
      "end": 8375765
    }, {
      "filename": "/Res/graphics/manared.psi",
      "start": 8375765,
      "end": 8375893
    }, {
      "filename": "/Res/graphics/manawhite.psi",
      "start": 8375893,
      "end": 8376021
    }, {
      "filename": "/Res/graphics/menubar.png",
      "start": 8376021,
      "end": 8401261
    }, {
      "filename": "/Res/graphics/menubgdeckeditor.jpg",
      "start": 8401261,
      "end": 8437107
    }, {
      "filename": "/Res/graphics/menucorner.png",
      "start": 8437107,
      "end": 8437533
    }, {
      "filename": "/Res/graphics/menuholder.png",
      "start": 8437533,
      "end": 8444685
    }, {
      "filename": "/Res/graphics/menuicons.png",
      "start": 8444685,
      "end": 8474830
    }, {
      "filename": "/Res/graphics/menupanel.jpg",
      "start": 8474830,
      "end": 8610324
    }, {
      "filename": "/Res/graphics/menuside.png",
      "start": 8610324,
      "end": 8610486
    }, {
      "filename": "/Res/graphics/menuside2.png",
      "start": 8610486,
      "end": 8610796
    }, {
      "filename": "/Res/graphics/menutitle.png",
      "start": 8610796,
      "end": 8730503
    }, {
      "filename": "/Res/graphics/miconslarge.png",
      "start": 8730503,
      "end": 8828197
    }, {
      "filename": "/Res/graphics/momir_unlocked.png",
      "start": 8828197,
      "end": 8870702
    }, {
      "filename": "/Res/graphics/morinfen_unlocked.png",
      "start": 8870702,
      "end": 8922165
    }, {
      "filename": "/Res/graphics/new.png",
      "start": 8922165,
      "end": 8924502
    }, {
      "filename": "/Res/graphics/noavatar.jpg",
      "start": 8924502,
      "end": 8926970
    }, {
      "filename": "/Res/graphics/paradise_unlocked.png",
      "start": 8926970,
      "end": 8978433
    }, {
      "filename": "/Res/graphics/particle1.psi",
      "start": 8978433,
      "end": 8978561
    }, {
      "filename": "/Res/graphics/particle2.psi",
      "start": 8978561,
      "end": 8978689
    }, {
      "filename": "/Res/graphics/particle3.psi",
      "start": 8978689,
      "end": 8978817
    }, {
      "filename": "/Res/graphics/particle4.psi",
      "start": 8978817,
      "end": 8978945
    }, {
      "filename": "/Res/graphics/particle5.psi",
      "start": 8978945,
      "end": 8979073
    }, {
      "filename": "/Res/graphics/particle6.psi",
      "start": 8979073,
      "end": 8979201
    }, {
      "filename": "/Res/graphics/particle7.psi",
      "start": 8979201,
      "end": 8979329
    }, {
      "filename": "/Res/graphics/particles.png",
      "start": 8979329,
      "end": 8991894
    }, {
      "filename": "/Res/graphics/phasebar.png",
      "start": 8991894,
      "end": 9032243
    }, {
      "filename": "/Res/graphics/phaseinfo.png",
      "start": 9032243,
      "end": 9037493
    }, {
      "filename": "/Res/graphics/preview.png",
      "start": 9037493,
      "end": 9098679
    }, {
      "filename": "/Res/graphics/pspavatarholder.png",
      "start": 9098679,
      "end": 9102497
    }, {
      "filename": "/Res/graphics/pspawardback.jpg",
      "start": 9102497,
      "end": 9143947
    }, {
      "filename": "/Res/graphics/pspbackdrop.jpg",
      "start": 9143947,
      "end": 9186563
    }, {
      "filename": "/Res/graphics/pspbackdropframe.png",
      "start": 9186563,
      "end": 9264628
    }, {
      "filename": "/Res/graphics/pspbgdeckeditor.jpg",
      "start": 9264628,
      "end": 9288979
    }, {
      "filename": "/Res/graphics/pspdeckmenu.png",
      "start": 9288979,
      "end": 9414419
    }, {
      "filename": "/Res/graphics/pspf3.dat",
      "start": 9414419,
      "end": 9416467
    }, {
      "filename": "/Res/graphics/pspf3.png",
      "start": 9416467,
      "end": 9446854
    }, {
      "filename": "/Res/graphics/pspfakebar.png",
      "start": 9446854,
      "end": 9449733
    }, {
      "filename": "/Res/graphics/pspmagic.dat",
      "start": 9449733,
      "end": 9451781
    }, {
      "filename": "/Res/graphics/pspmagic.png",
      "start": 9451781,
      "end": 9465039
    }, {
      "filename": "/Res/graphics/pspmenubgdeckeditor.jpg",
      "start": 9465039,
      "end": 9485374
    }, {
      "filename": "/Res/graphics/pspmenubgdeckeditor.png",
      "start": 9485374,
      "end": 9610814
    }, {
      "filename": "/Res/graphics/pspmenuholder.png",
      "start": 9610814,
      "end": 9613336
    }, {
      "filename": "/Res/graphics/pspmenupanel.jpg",
      "start": 9613336,
      "end": 9669355
    }, {
      "filename": "/Res/graphics/pspmenutitle.png",
      "start": 9669355,
      "end": 9700200
    }, {
      "filename": "/Res/graphics/pspshop.jpg",
      "start": 9700200,
      "end": 9845317
    }, {
      "filename": "/Res/graphics/pspshop_light.jpg",
      "start": 9845317,
      "end": 9858054
    }, {
      "filename": "/Res/graphics/pspsimon.dat",
      "start": 9858054,
      "end": 9860102
    }, {
      "filename": "/Res/graphics/pspsimon.png",
      "start": 9860102,
      "end": 9880528
    }, {
      "filename": "/Res/graphics/pspstatsholder.png",
      "start": 9880528,
      "end": 9887576
    }, {
      "filename": "/Res/graphics/psptaskboard.png",
      "start": 9887576,
      "end": 10018332
    }, {
      "filename": "/Res/graphics/psptextscroller.png",
      "start": 10018332,
      "end": 10035698
    }, {
      "filename": "/Res/graphics/psptextscrollershadow.png",
      "start": 10035698,
      "end": 10037047
    }, {
      "filename": "/Res/graphics/psptrophy.png",
      "start": 10037047,
      "end": 10071418
    }, {
      "filename": "/Res/graphics/psptrophy_prx_eviltwin.png",
      "start": 10071418,
      "end": 10101764
    }, {
      "filename": "/Res/graphics/psptrophy_prx_handler.png",
      "start": 10101764,
      "end": 10134801
    }, {
      "filename": "/Res/graphics/psptrophy_prx_rimom.png",
      "start": 10134801,
      "end": 10159479
    }, {
      "filename": "/Res/graphics/psptrophy_prx_rnddeck.png",
      "start": 10159479,
      "end": 10190032
    }, {
      "filename": "/Res/graphics/psptrophy_set.png",
      "start": 10190032,
      "end": 10223786
    }, {
      "filename": "/Res/graphics/randomdeck_unlocked.png",
      "start": 10223786,
      "end": 10270527
    }, {
      "filename": "/Res/graphics/set_unlocked.png",
      "start": 10270527,
      "end": 10309426
    }, {
      "filename": "/Res/graphics/shadows.png",
      "start": 10309426,
      "end": 10309706
    }, {
      "filename": "/Res/graphics/shop.jpg",
      "start": 10309706,
      "end": 10724239
    }, {
      "filename": "/Res/graphics/shop_aliasing.png",
      "start": 10724239,
      "end": 10783413
    }, {
      "filename": "/Res/graphics/shop_light.jpg",
      "start": 10783413,
      "end": 10937119
    }, {
      "filename": "/Res/graphics/simon.asc",
      "start": 10937119,
      "end": 10941691
    }, {
      "filename": "/Res/graphics/simon.dat",
      "start": 10941691,
      "end": 10943739
    }, {
      "filename": "/Res/graphics/simon.font",
      "start": 10943739,
      "end": 11570031
    }, {
      "filename": "/Res/graphics/simon.gbk",
      "start": 11570031,
      "end": 12158847
    }, {
      "filename": "/Res/graphics/simon.png",
      "start": 12158847,
      "end": 12340526
    }, {
      "filename": "/Res/graphics/simon_pink.png",
      "start": 12340526,
      "end": 12342895
    }, {
      "filename": "/Res/graphics/smallface.asc",
      "start": 12342895,
      "end": 12347467
    }, {
      "filename": "/Res/graphics/smallface.dat",
      "start": 12347467,
      "end": 12349515
    }, {
      "filename": "/Res/graphics/smallface.font",
      "start": 12349515,
      "end": 12975735
    }, {
      "filename": "/Res/graphics/smallface.gbk",
      "start": 12975735,
      "end": 13564551
    }, {
      "filename": "/Res/graphics/smallface.png",
      "start": 13564551,
      "end": 13565463
    }, {
      "filename": "/Res/graphics/spade.png",
      "start": 13565463,
      "end": 13565701
    }, {
      "filename": "/Res/graphics/spade_ul.png",
      "start": 13565701,
      "end": 13568632
    }, {
      "filename": "/Res/graphics/spade_ur.png",
      "start": 13568632,
      "end": 13571563
    }, {
      "filename": "/Res/graphics/stars.psi",
      "start": 13571563,
      "end": 13571691
    }, {
      "filename": "/Res/graphics/statsholder.png",
      "start": 13571691,
      "end": 13580650
    }, {
      "filename": "/Res/graphics/stonehewer_unlocked.png",
      "start": 13580650,
      "end": 13594107
    }, {
      "filename": "/Res/graphics/taskboard.png",
      "start": 13594107,
      "end": 14095116
    }, {
      "filename": "/Res/graphics/textscroller.png",
      "start": 14095116,
      "end": 14173158
    }, {
      "filename": "/Res/graphics/textscrollershadow.png",
      "start": 14173158,
      "end": 14177305
    }, {
      "filename": "/Res/graphics/themeinfo.txt",
      "start": 14177305,
      "end": 14177324
    }, {
      "filename": "/Res/graphics/titania_unlocked.png",
      "start": 14177324,
      "end": 14228787
    }, {
      "filename": "/Res/graphics/tooltips.png",
      "start": 14228787,
      "end": 14250383
    }, {
      "filename": "/Res/graphics/top_bar.png",
      "start": 14250383,
      "end": 14250584
    }, {
      "filename": "/Res/graphics/top_corner.png",
      "start": 14250584,
      "end": 14250923
    }, {
      "filename": "/Res/graphics/trophy.png",
      "start": 14250923,
      "end": 14777556
    }, {
      "filename": "/Res/graphics/trophy_prx_eviltwin.png",
      "start": 14777556,
      "end": 15304189
    }, {
      "filename": "/Res/graphics/trophy_prx_handler.png",
      "start": 15304189,
      "end": 15830822
    }, {
      "filename": "/Res/graphics/trophy_prx_rimom.png",
      "start": 15830822,
      "end": 16357455
    }, {
      "filename": "/Res/graphics/trophy_prx_rnddeck.png",
      "start": 16357455,
      "end": 16884088
    }, {
      "filename": "/Res/graphics/trophy_set.png",
      "start": 16884088,
      "end": 17410721
    }, {
      "filename": "/Res/graphics/unlocked.png",
      "start": 17410721,
      "end": 17462184
    }, {
      "filename": "/Res/graphics/vert_bar.png",
      "start": 17462184,
      "end": 17462404
    }, {
      "filename": "/Res/graphics/wallpapers.txt",
      "start": 17462404,
      "end": 17462795
    }, {
      "filename": "/Res/graphics/wallpapers/final_saga1.jpg",
      "start": 17462795,
      "end": 17494476
    }, {
      "filename": "/Res/graphics/wallpapers/final_saga2.jpg",
      "start": 17494476,
      "end": 17546691
    }, {
      "filename": "/Res/graphics/wallpapers/final_saga3.jpg",
      "start": 17546691,
      "end": 17573856
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_chandra.jpg",
      "start": 17573856,
      "end": 17612342
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_elsXIII.jpg",
      "start": 17612342,
      "end": 17655348
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_garruk.jpg",
      "start": 17655348,
      "end": 17708258
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_hero_wagic.jpg",
      "start": 17708258,
      "end": 17738540
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_jace.jpg",
      "start": 17738540,
      "end": 17782944
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_ravager.jpg",
      "start": 17782944,
      "end": 17842154
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_sarkhan_vol.jpg",
      "start": 17842154,
      "end": 17923331
    }, {
      "filename": "/Res/graphics/wallpapers/kaioshin_sorin.jpg",
      "start": 17923331,
      "end": 17968528
    }, {
      "filename": "/Res/graphics/wallpapers/wagic1.jpg",
      "start": 17968528,
      "end": 18001974
    }, {
      "filename": "/Res/graphics/wood.png",
      "start": 18001974,
      "end": 18023796
    }, {
      "filename": "/Res/lang/cn.txt",
      "start": 18023796,
      "end": 18326283
    }, {
      "filename": "/Res/lang/cn_cards.txt",
      "start": 18326283,
      "end": 19443875
    }, {
      "filename": "/Res/lang/cn_decks.txt",
      "start": 19443875,
      "end": 19453480
    }, {
      "filename": "/Res/lang/de.txt",
      "start": 19453480,
      "end": 19825741
    }, {
      "filename": "/Res/lang/de_cards.txt",
      "start": 19825741,
      "end": 21498196
    }, {
      "filename": "/Res/lang/dontcare.txt",
      "start": 21498196,
      "end": 21498458
    }, {
      "filename": "/Res/lang/en.txt",
      "start": 21498458,
      "end": 21498532
    }, {
      "filename": "/Res/lang/es.txt",
      "start": 21498532,
      "end": 22010919
    }, {
      "filename": "/Res/lang/es_cards.txt",
      "start": 22010919,
      "end": 24164780
    }, {
      "filename": "/Res/lang/fr.txt",
      "start": 24164780,
      "end": 24527254
    }, {
      "filename": "/Res/lang/fr_cards.txt",
      "start": 24527254,
      "end": 25852128
    }, {
      "filename": "/Res/lang/it.txt",
      "start": 25852128,
      "end": 25894321
    }, {
      "filename": "/Res/lang/it_cards.txt",
      "start": 25894321,
      "end": 28308770
    }, {
      "filename": "/Res/lang/jp.txt",
      "start": 28308770,
      "end": 28321839
    }, {
      "filename": "/Res/lang/jp_cards.txt",
      "start": 28321839,
      "end": 28382475
    }, {
      "filename": "/Res/lang/pt.txt",
      "start": 28382475,
      "end": 28406440
    }, {
      "filename": "/Res/lang/rs.txt",
      "start": 28406440,
      "end": 28420821
    }, {
      "filename": "/Res/lang/spot.rb",
      "start": 28420821,
      "end": 28421059
    }, {
      "filename": "/Res/missing_cards_by_sets/10E.txt",
      "start": 28421059,
      "end": 28422989
    }, {
      "filename": "/Res/missing_cards_by_sets/2ED.txt",
      "start": 28422989,
      "end": 28433104
    }, {
      "filename": "/Res/missing_cards_by_sets/2X2.txt",
      "start": 28433104,
      "end": 28440670
    }, {
      "filename": "/Res/missing_cards_by_sets/2XM.txt",
      "start": 28440670,
      "end": 28442128
    }, {
      "filename": "/Res/missing_cards_by_sets/4ED.txt",
      "start": 28442128,
      "end": 28451136
    }, {
      "filename": "/Res/missing_cards_by_sets/5DN.txt",
      "start": 28451136,
      "end": 28452043
    }, {
      "filename": "/Res/missing_cards_by_sets/5ED.txt",
      "start": 28452043,
      "end": 28462316
    }, {
      "filename": "/Res/missing_cards_by_sets/6ED.txt",
      "start": 28462316,
      "end": 28465321
    }, {
      "filename": "/Res/missing_cards_by_sets/7ED.txt",
      "start": 28465321,
      "end": 28466408
    }, {
      "filename": "/Res/missing_cards_by_sets/8ED.txt",
      "start": 28466408,
      "end": 28468241
    }, {
      "filename": "/Res/missing_cards_by_sets/9ED.txt",
      "start": 28468241,
      "end": 28470140
    }, {
      "filename": "/Res/missing_cards_by_sets/A25.txt",
      "start": 28470140,
      "end": 28473280
    }, {
      "filename": "/Res/missing_cards_by_sets/AER.txt",
      "start": 28473280,
      "end": 28474768
    }, {
      "filename": "/Res/missing_cards_by_sets/AKH.txt",
      "start": 28474768,
      "end": 28475406
    }, {
      "filename": "/Res/missing_cards_by_sets/AKR.txt",
      "start": 28475406,
      "end": 28476733
    }, {
      "filename": "/Res/missing_cards_by_sets/ALA.txt",
      "start": 28476733,
      "end": 28478835
    }, {
      "filename": "/Res/missing_cards_by_sets/ALL.txt",
      "start": 28478835,
      "end": 28487202
    }, {
      "filename": "/Res/missing_cards_by_sets/APC.txt",
      "start": 28487202,
      "end": 28489927
    }, {
      "filename": "/Res/missing_cards_by_sets/ARB.txt",
      "start": 28489927,
      "end": 28490586
    }, {
      "filename": "/Res/missing_cards_by_sets/ARN.txt",
      "start": 28490586,
      "end": 28495319
    }, {
      "filename": "/Res/missing_cards_by_sets/ATQ.txt",
      "start": 28495319,
      "end": 28500322
    }, {
      "filename": "/Res/missing_cards_by_sets/AVR.txt",
      "start": 28500322,
      "end": 28503536
    }, {
      "filename": "/Res/missing_cards_by_sets/BBD.txt",
      "start": 28503536,
      "end": 28506364
    }, {
      "filename": "/Res/missing_cards_by_sets/BFZ.txt",
      "start": 28506364,
      "end": 28506716
    }, {
      "filename": "/Res/missing_cards_by_sets/BNG.txt",
      "start": 28506716,
      "end": 28508746
    }, {
      "filename": "/Res/missing_cards_by_sets/BOK.txt",
      "start": 28508746,
      "end": 28514225
    }, {
      "filename": "/Res/missing_cards_by_sets/BRC.txt",
      "start": 28514225,
      "end": 28517222
    }, {
      "filename": "/Res/missing_cards_by_sets/BRR.txt",
      "start": 28517222,
      "end": 28519478
    }, {
      "filename": "/Res/missing_cards_by_sets/BTD.txt",
      "start": 28519478,
      "end": 28519720
    }, {
      "filename": "/Res/missing_cards_by_sets/C13.txt",
      "start": 28519720,
      "end": 28526444
    }, {
      "filename": "/Res/missing_cards_by_sets/C14.txt",
      "start": 28526444,
      "end": 28531176
    }, {
      "filename": "/Res/missing_cards_by_sets/C15.txt",
      "start": 28531176,
      "end": 28534611
    }, {
      "filename": "/Res/missing_cards_by_sets/C16.txt",
      "start": 28534611,
      "end": 28539637
    }, {
      "filename": "/Res/missing_cards_by_sets/C17.txt",
      "start": 28539637,
      "end": 28542915
    }, {
      "filename": "/Res/missing_cards_by_sets/C18.txt",
      "start": 28542915,
      "end": 28547191
    }, {
      "filename": "/Res/missing_cards_by_sets/C19.txt",
      "start": 28547191,
      "end": 28557226
    }, {
      "filename": "/Res/missing_cards_by_sets/C20.txt",
      "start": 28557226,
      "end": 28561782
    }, {
      "filename": "/Res/missing_cards_by_sets/C21.txt",
      "start": 28561782,
      "end": 28566787
    }, {
      "filename": "/Res/missing_cards_by_sets/CFX.txt",
      "start": 28566787,
      "end": 28567234
    }, {
      "filename": "/Res/missing_cards_by_sets/CHK.txt",
      "start": 28567234,
      "end": 28576066
    }, {
      "filename": "/Res/missing_cards_by_sets/CHR.txt",
      "start": 28576066,
      "end": 28583181
    }, {
      "filename": "/Res/missing_cards_by_sets/CLB.txt",
      "start": 28583181,
      "end": 28596232
    }, {
      "filename": "/Res/missing_cards_by_sets/CM1.txt",
      "start": 28596232,
      "end": 28597117
    }, {
      "filename": "/Res/missing_cards_by_sets/CM2.txt",
      "start": 28597117,
      "end": 28601424
    }, {
      "filename": "/Res/missing_cards_by_sets/CMA.txt",
      "start": 28601424,
      "end": 28603671
    }, {
      "filename": "/Res/missing_cards_by_sets/CMD.txt",
      "start": 28603671,
      "end": 28609899
    }, {
      "filename": "/Res/missing_cards_by_sets/CMM.txt",
      "start": 28609899,
      "end": 28626164
    }, {
      "filename": "/Res/missing_cards_by_sets/CMR.txt",
      "start": 28626164,
      "end": 28631756
    }, {
      "filename": "/Res/missing_cards_by_sets/CN2.txt",
      "start": 28631756,
      "end": 28641510
    }, {
      "filename": "/Res/missing_cards_by_sets/CNS.txt",
      "start": 28641510,
      "end": 28650588
    }, {
      "filename": "/Res/missing_cards_by_sets/CSP.txt",
      "start": 28650588,
      "end": 28656689
    }, {
      "filename": "/Res/missing_cards_by_sets/DBL.txt",
      "start": 28656689,
      "end": 28657066
    }, {
      "filename": "/Res/missing_cards_by_sets/DDN.txt",
      "start": 28657066,
      "end": 28658195
    }, {
      "filename": "/Res/missing_cards_by_sets/DDS.txt",
      "start": 28658195,
      "end": 28658492
    }, {
      "filename": "/Res/missing_cards_by_sets/DDT.txt",
      "start": 28658492,
      "end": 28658926
    }, {
      "filename": "/Res/missing_cards_by_sets/DDU.txt",
      "start": 28658926,
      "end": 28659232
    }, {
      "filename": "/Res/missing_cards_by_sets/DGM.txt",
      "start": 28659232,
      "end": 28661614
    }, {
      "filename": "/Res/missing_cards_by_sets/DIS.txt",
      "start": 28661614,
      "end": 28665798
    }, {
      "filename": "/Res/missing_cards_by_sets/DKA.txt",
      "start": 28665798,
      "end": 28668811
    }, {
      "filename": "/Res/missing_cards_by_sets/DM.txt",
      "start": 28668811,
      "end": 28669150
    }, {
      "filename": "/Res/missing_cards_by_sets/DMC.txt",
      "start": 28669150,
      "end": 28669565
    }, {
      "filename": "/Res/missing_cards_by_sets/DMR.txt",
      "start": 28669565,
      "end": 28670817
    }, {
      "filename": "/Res/missing_cards_by_sets/DOM.txt",
      "start": 28670817,
      "end": 28671465
    }, {
      "filename": "/Res/missing_cards_by_sets/DRK.txt",
      "start": 28671465,
      "end": 28676616
    }, {
      "filename": "/Res/missing_cards_by_sets/DST.txt",
      "start": 28676616,
      "end": 28678838
    }, {
      "filename": "/Res/missing_cards_by_sets/DTK.txt",
      "start": 28678838,
      "end": 28683529
    }, {
      "filename": "/Res/missing_cards_by_sets/E01.txt",
      "start": 28683529,
      "end": 28684856
    }, {
      "filename": "/Res/missing_cards_by_sets/ELD.txt",
      "start": 28684856,
      "end": 28685189
    }, {
      "filename": "/Res/missing_cards_by_sets/EMA.txt",
      "start": 28685189,
      "end": 28686178
    }, {
      "filename": "/Res/missing_cards_by_sets/EMN.txt",
      "start": 28686178,
      "end": 28688822
    }, {
      "filename": "/Res/missing_cards_by_sets/EVE.txt",
      "start": 28688822,
      "end": 28690487
    }, {
      "filename": "/Res/missing_cards_by_sets/EXO.txt",
      "start": 28690487,
      "end": 28693230
    }, {
      "filename": "/Res/missing_cards_by_sets/FEM.txt",
      "start": 28693230,
      "end": 28701175
    }, {
      "filename": "/Res/missing_cards_by_sets/FRF.txt",
      "start": 28701175,
      "end": 28706189
    }, {
      "filename": "/Res/missing_cards_by_sets/FUT.txt",
      "start": 28706189,
      "end": 28710753
    }, {
      "filename": "/Res/missing_cards_by_sets/FVE.txt",
      "start": 28710753,
      "end": 28711037
    }, {
      "filename": "/Res/missing_cards_by_sets/GK1.txt",
      "start": 28711037,
      "end": 28712928
    }, {
      "filename": "/Res/missing_cards_by_sets/GK2.txt",
      "start": 28712928,
      "end": 28714116
    }, {
      "filename": "/Res/missing_cards_by_sets/GPT.txt",
      "start": 28714116,
      "end": 28715949
    }, {
      "filename": "/Res/missing_cards_by_sets/GRN.txt",
      "start": 28715949,
      "end": 28716824
    }, {
      "filename": "/Res/missing_cards_by_sets/GTC.txt",
      "start": 28716824,
      "end": 28722522
    }, {
      "filename": "/Res/missing_cards_by_sets/H17.txt",
      "start": 28722522,
      "end": 28722809
    }, {
      "filename": "/Res/missing_cards_by_sets/HA4.txt",
      "start": 28722809,
      "end": 28723051
    }, {
      "filename": "/Res/missing_cards_by_sets/HA5.txt",
      "start": 28723051,
      "end": 28723515
    }, {
      "filename": "/Res/missing_cards_by_sets/HML.txt",
      "start": 28723515,
      "end": 28728293
    }, {
      "filename": "/Res/missing_cards_by_sets/HOP.txt",
      "start": 28728293,
      "end": 28728961
    }, {
      "filename": "/Res/missing_cards_by_sets/HOU.txt",
      "start": 28728961,
      "end": 28729345
    }, {
      "filename": "/Res/missing_cards_by_sets/HTR.txt",
      "start": 28729345,
      "end": 28729919
    }, {
      "filename": "/Res/missing_cards_by_sets/ICE.txt",
      "start": 28729919,
      "end": 28751241
    }, {
      "filename": "/Res/missing_cards_by_sets/IKO.txt",
      "start": 28751241,
      "end": 28754795
    }, {
      "filename": "/Res/missing_cards_by_sets/IMA.txt",
      "start": 28754795,
      "end": 28755140
    }, {
      "filename": "/Res/missing_cards_by_sets/INV.txt",
      "start": 28755140,
      "end": 28760555
    }, {
      "filename": "/Res/missing_cards_by_sets/ISD.txt",
      "start": 28760555,
      "end": 28761636
    }, {
      "filename": "/Res/missing_cards_by_sets/IVG.txt",
      "start": 28761636,
      "end": 28762024
    }, {
      "filename": "/Res/missing_cards_by_sets/J22.txt",
      "start": 28762024,
      "end": 28765267
    }, {
      "filename": "/Res/missing_cards_by_sets/JOU.txt",
      "start": 28765267,
      "end": 28766669
    }, {
      "filename": "/Res/missing_cards_by_sets/JUD.txt",
      "start": 28766669,
      "end": 28769009
    }, {
      "filename": "/Res/missing_cards_by_sets/JVC.txt",
      "start": 28769009,
      "end": 28770676
    }, {
      "filename": "/Res/missing_cards_by_sets/KHM.txt",
      "start": 28770676,
      "end": 28771189
    }, {
      "filename": "/Res/missing_cards_by_sets/KLD.txt",
      "start": 28771189,
      "end": 28773517
    }, {
      "filename": "/Res/missing_cards_by_sets/KLR.txt",
      "start": 28773517,
      "end": 28775632
    }, {
      "filename": "/Res/missing_cards_by_sets/KTK.txt",
      "start": 28775632,
      "end": 28779320
    }, {
      "filename": "/Res/missing_cards_by_sets/KVD.txt",
      "start": 28779320,
      "end": 28779983
    }, {
      "filename": "/Res/missing_cards_by_sets/LEA.txt",
      "start": 28779983,
      "end": 28790098
    }, {
      "filename": "/Res/missing_cards_by_sets/LEB.txt",
      "start": 28790098,
      "end": 28800213
    }, {
      "filename": "/Res/missing_cards_by_sets/LEG.txt",
      "start": 28800213,
      "end": 28819831
    }, {
      "filename": "/Res/missing_cards_by_sets/LGN.txt",
      "start": 28819831,
      "end": 28823153
    }, {
      "filename": "/Res/missing_cards_by_sets/LRW.txt",
      "start": 28823153,
      "end": 28837540
    }, {
      "filename": "/Res/missing_cards_by_sets/LTC.txt",
      "start": 28837540,
      "end": 28845626
    }, {
      "filename": "/Res/missing_cards_by_sets/LTR.txt",
      "start": 28845626,
      "end": 28847228
    }, {
      "filename": "/Res/missing_cards_by_sets/M10.txt",
      "start": 28847228,
      "end": 28849335
    }, {
      "filename": "/Res/missing_cards_by_sets/M11.txt",
      "start": 28849335,
      "end": 28851349
    }, {
      "filename": "/Res/missing_cards_by_sets/M12.txt",
      "start": 28851349,
      "end": 28853074
    }, {
      "filename": "/Res/missing_cards_by_sets/M13.txt",
      "start": 28853074,
      "end": 28853762
    }, {
      "filename": "/Res/missing_cards_by_sets/M14.txt",
      "start": 28853762,
      "end": 28853995
    }, {
      "filename": "/Res/missing_cards_by_sets/M15.txt",
      "start": 28853995,
      "end": 28856045
    }, {
      "filename": "/Res/missing_cards_by_sets/M19.txt",
      "start": 28856045,
      "end": 28857281
    }, {
      "filename": "/Res/missing_cards_by_sets/M20.txt",
      "start": 28857281,
      "end": 28858841
    }, {
      "filename": "/Res/missing_cards_by_sets/M21.txt",
      "start": 28858841,
      "end": 28860925
    }, {
      "filename": "/Res/missing_cards_by_sets/MAT.txt",
      "start": 28860925,
      "end": 28861587
    }, {
      "filename": "/Res/missing_cards_by_sets/MB1.txt",
      "start": 28861587,
      "end": 28870531
    }, {
      "filename": "/Res/missing_cards_by_sets/MBS.txt",
      "start": 28870531,
      "end": 28871403
    }, {
      "filename": "/Res/missing_cards_by_sets/ME1.txt",
      "start": 28871403,
      "end": 28877431
    }, {
      "filename": "/Res/missing_cards_by_sets/ME2.txt",
      "start": 28877431,
      "end": 28884165
    }, {
      "filename": "/Res/missing_cards_by_sets/ME3.txt",
      "start": 28884165,
      "end": 28889968
    }, {
      "filename": "/Res/missing_cards_by_sets/ME4.txt",
      "start": 28889968,
      "end": 28895002
    }, {
      "filename": "/Res/missing_cards_by_sets/MH1.txt",
      "start": 28895002,
      "end": 28897598
    }, {
      "filename": "/Res/missing_cards_by_sets/MH2.txt",
      "start": 28897598,
      "end": 28899462
    }, {
      "filename": "/Res/missing_cards_by_sets/MIC.txt",
      "start": 28899462,
      "end": 28899869
    }, {
      "filename": "/Res/missing_cards_by_sets/MID.txt",
      "start": 28899869,
      "end": 28900246
    }, {
      "filename": "/Res/missing_cards_by_sets/MIR.txt",
      "start": 28900246,
      "end": 28908059
    }, {
      "filename": "/Res/missing_cards_by_sets/MM2.txt",
      "start": 28908059,
      "end": 28908733
    }, {
      "filename": "/Res/missing_cards_by_sets/MM3.txt",
      "start": 28908733,
      "end": 28909990
    }, {
      "filename": "/Res/missing_cards_by_sets/MMA.txt",
      "start": 28909990,
      "end": 28912710
    }, {
      "filename": "/Res/missing_cards_by_sets/MOC.txt",
      "start": 28912710,
      "end": 28960064
    }, {
      "filename": "/Res/missing_cards_by_sets/MOM.txt",
      "start": 28960064,
      "end": 28960397
    }, {
      "filename": "/Res/missing_cards_by_sets/MOR.txt",
      "start": 28960397,
      "end": 28965145
    }, {
      "filename": "/Res/missing_cards_by_sets/MP2.txt",
      "start": 28965145,
      "end": 28966115
    }, {
      "filename": "/Res/missing_cards_by_sets/MPS.txt",
      "start": 28966115,
      "end": 28967075
    }, {
      "filename": "/Res/missing_cards_by_sets/MRD.txt",
      "start": 28967075,
      "end": 28973363
    }, {
      "filename": "/Res/missing_cards_by_sets/MRQ.txt",
      "start": 28973363,
      "end": 28976262
    }, {
      "filename": "/Res/missing_cards_by_sets/MUL.txt",
      "start": 28976262,
      "end": 28979572
    }, {
      "filename": "/Res/missing_cards_by_sets/NCC.txt",
      "start": 28979572,
      "end": 28982329
    }, {
      "filename": "/Res/missing_cards_by_sets/NEC.txt",
      "start": 28982329,
      "end": 28982941
    }, {
      "filename": "/Res/missing_cards_by_sets/NEO.txt",
      "start": 28982941,
      "end": 28984999
    }, {
      "filename": "/Res/missing_cards_by_sets/NMS.txt",
      "start": 28984999,
      "end": 28986486
    }, {
      "filename": "/Res/missing_cards_by_sets/NPH.txt",
      "start": 28986486,
      "end": 28987962
    }, {
      "filename": "/Res/missing_cards_by_sets/ODY.txt",
      "start": 28987962,
      "end": 28993716
    }, {
      "filename": "/Res/missing_cards_by_sets/OGW.txt",
      "start": 28993716,
      "end": 28994778
    }, {
      "filename": "/Res/missing_cards_by_sets/ONC.txt",
      "start": 28994778,
      "end": 28995812
    }, {
      "filename": "/Res/missing_cards_by_sets/ONE.txt",
      "start": 28995812,
      "end": 28999736
    }, {
      "filename": "/Res/missing_cards_by_sets/ONS.txt",
      "start": 28999736,
      "end": 29005413
    }, {
      "filename": "/Res/missing_cards_by_sets/ORI.txt",
      "start": 29005413,
      "end": 29008607
    }, {
      "filename": "/Res/missing_cards_by_sets/P02.txt",
      "start": 29008607,
      "end": 29008772
    }, {
      "filename": "/Res/missing_cards_by_sets/PAL04.txt",
      "start": 29008772,
      "end": 29010095
    }, {
      "filename": "/Res/missing_cards_by_sets/PC2.txt",
      "start": 29010095,
      "end": 29010931
    }, {
      "filename": "/Res/missing_cards_by_sets/PCA.txt",
      "start": 29010931,
      "end": 29011767
    }, {
      "filename": "/Res/missing_cards_by_sets/PCY.txt",
      "start": 29011767,
      "end": 29015281
    }, {
      "filename": "/Res/missing_cards_by_sets/PDS.txt",
      "start": 29015281,
      "end": 29015804
    }, {
      "filename": "/Res/missing_cards_by_sets/PHPR.txt",
      "start": 29015804,
      "end": 29016043
    }, {
      "filename": "/Res/missing_cards_by_sets/PI13.txt",
      "start": 29016043,
      "end": 29016445
    }, {
      "filename": "/Res/missing_cards_by_sets/PLC.txt",
      "start": 29016445,
      "end": 29021208
    }, {
      "filename": "/Res/missing_cards_by_sets/PLIST.txt",
      "start": 29021208,
      "end": 29028041
    }, {
      "filename": "/Res/missing_cards_by_sets/PLS.txt",
      "start": 29028041,
      "end": 29029127
    }, {
      "filename": "/Res/missing_cards_by_sets/PRM.txt",
      "start": 29029127,
      "end": 29041447
    }, {
      "filename": "/Res/missing_cards_by_sets/PS11.txt",
      "start": 29041447,
      "end": 29041592
    }, {
      "filename": "/Res/missing_cards_by_sets/PSAL.txt",
      "start": 29041592,
      "end": 29044424
    }, {
      "filename": "/Res/missing_cards_by_sets/PTK.txt",
      "start": 29044424,
      "end": 29044818
    }, {
      "filename": "/Res/missing_cards_by_sets/PUMA.txt",
      "start": 29044818,
      "end": 29046197
    }, {
      "filename": "/Res/missing_cards_by_sets/PZ1.txt",
      "start": 29046197,
      "end": 29048954
    }, {
      "filename": "/Res/missing_cards_by_sets/PZ2.txt",
      "start": 29048954,
      "end": 29053954
    }, {
      "filename": "/Res/missing_cards_by_sets/Q06.txt",
      "start": 29053954,
      "end": 29054335
    }, {
      "filename": "/Res/missing_cards_by_sets/RAV.txt",
      "start": 29054335,
      "end": 29059271
    }, {
      "filename": "/Res/missing_cards_by_sets/RNA.txt",
      "start": 29059271,
      "end": 29059962
    }, {
      "filename": "/Res/missing_cards_by_sets/ROE.txt",
      "start": 29059962,
      "end": 29061735
    }, {
      "filename": "/Res/missing_cards_by_sets/RTR.txt",
      "start": 29061735,
      "end": 29063382
    }, {
      "filename": "/Res/missing_cards_by_sets/RV.txt",
      "start": 29063382,
      "end": 29070862
    }, {
      "filename": "/Res/missing_cards_by_sets/S99.txt",
      "start": 29070862,
      "end": 29071027
    }, {
      "filename": "/Res/missing_cards_by_sets/SCG.txt",
      "start": 29071027,
      "end": 29074574
    }, {
      "filename": "/Res/missing_cards_by_sets/SHM.txt",
      "start": 29074574,
      "end": 29077700
    }, {
      "filename": "/Res/missing_cards_by_sets/SIR.txt",
      "start": 29077700,
      "end": 29080401
    }, {
      "filename": "/Res/missing_cards_by_sets/SIS.txt",
      "start": 29080401,
      "end": 29081220
    }, {
      "filename": "/Res/missing_cards_by_sets/SOI.txt",
      "start": 29081220,
      "end": 29083088
    }, {
      "filename": "/Res/missing_cards_by_sets/SOK.txt",
      "start": 29083088,
      "end": 29087600
    }, {
      "filename": "/Res/missing_cards_by_sets/SOM.txt",
      "start": 29087600,
      "end": 29090055
    }, {
      "filename": "/Res/missing_cards_by_sets/SS1.txt",
      "start": 29090055,
      "end": 29090339
    }, {
      "filename": "/Res/missing_cards_by_sets/STA.txt",
      "start": 29090339,
      "end": 29090664
    }, {
      "filename": "/Res/missing_cards_by_sets/STH.txt",
      "start": 29090664,
      "end": 29095145
    }, {
      "filename": "/Res/missing_cards_by_sets/TD0.txt",
      "start": 29095145,
      "end": 29096877
    }, {
      "filename": "/Res/missing_cards_by_sets/THB.txt",
      "start": 29096877,
      "end": 29098319
    }, {
      "filename": "/Res/missing_cards_by_sets/THS.txt",
      "start": 29098319,
      "end": 29098571
    }, {
      "filename": "/Res/missing_cards_by_sets/TMP.txt",
      "start": 29098571,
      "end": 29106745
    }, {
      "filename": "/Res/missing_cards_by_sets/TOR.txt",
      "start": 29106745,
      "end": 29107832
    }, {
      "filename": "/Res/missing_cards_by_sets/TPR.txt",
      "start": 29107832,
      "end": 29111584
    }, {
      "filename": "/Res/missing_cards_by_sets/TSB.txt",
      "start": 29111584,
      "end": 29114305
    }, {
      "filename": "/Res/missing_cards_by_sets/TSP.txt",
      "start": 29114305,
      "end": 29118844
    }, {
      "filename": "/Res/missing_cards_by_sets/TSR.txt",
      "start": 29118844,
      "end": 29122730
    }, {
      "filename": "/Res/missing_cards_by_sets/UDS.txt",
      "start": 29122730,
      "end": 29123245
    }, {
      "filename": "/Res/missing_cards_by_sets/UGL.txt",
      "start": 29123245,
      "end": 29141283
    }, {
      "filename": "/Res/missing_cards_by_sets/ULG.txt",
      "start": 29141283,
      "end": 29142266
    }, {
      "filename": "/Res/missing_cards_by_sets/UMA.txt",
      "start": 29142266,
      "end": 29144907
    }, {
      "filename": "/Res/missing_cards_by_sets/UND.txt",
      "start": 29144907,
      "end": 29163158
    }, {
      "filename": "/Res/missing_cards_by_sets/UNH.txt",
      "start": 29163158,
      "end": 29195240
    }, {
      "filename": "/Res/missing_cards_by_sets/USG.txt",
      "start": 29195240,
      "end": 29198136
    }, {
      "filename": "/Res/missing_cards_by_sets/UST.txt",
      "start": 29198136,
      "end": 29252389
    }, {
      "filename": "/Res/missing_cards_by_sets/VIS.txt",
      "start": 29252389,
      "end": 29259182
    }, {
      "filename": "/Res/missing_cards_by_sets/VMA.txt",
      "start": 29259182,
      "end": 29262871
    }, {
      "filename": "/Res/missing_cards_by_sets/VOC.txt",
      "start": 29262871,
      "end": 29263913
    }, {
      "filename": "/Res/missing_cards_by_sets/VVK.txt",
      "start": 29263913,
      "end": 29264621
    }, {
      "filename": "/Res/missing_cards_by_sets/WAR.txt",
      "start": 29264621,
      "end": 29264893
    }, {
      "filename": "/Res/missing_cards_by_sets/WTH.txt",
      "start": 29264893,
      "end": 29267928
    }, {
      "filename": "/Res/missing_cards_by_sets/WWK.txt",
      "start": 29267928,
      "end": 29268618
    }, {
      "filename": "/Res/missing_cards_by_sets/ZNC.txt",
      "start": 29268618,
      "end": 29269447
    }, {
      "filename": "/Res/missing_cards_by_sets/missingCardList.txt",
      "start": 29269447,
      "end": 29276354
    }, {
      "filename": "/Res/oldthemes/Christmas/artifact_thumb.jpg",
      "start": 29276354,
      "end": 29296325
    }, {
      "filename": "/Res/oldthemes/Christmas/back.jpg",
      "start": 29296325,
      "end": 29370064
    }, {
      "filename": "/Res/oldthemes/Christmas/back_thumb.jpg",
      "start": 29370064,
      "end": 29393806
    }, {
      "filename": "/Res/oldthemes/Christmas/backdrop.jpg",
      "start": 29393806,
      "end": 29522144
    }, {
      "filename": "/Res/oldthemes/Christmas/black_thumb.jpg",
      "start": 29522144,
      "end": 29542364
    }, {
      "filename": "/Res/oldthemes/Christmas/blue_thumb.jpg",
      "start": 29542364,
      "end": 29563292
    }, {
      "filename": "/Res/oldthemes/Christmas/gold_thumb.jpg",
      "start": 29563292,
      "end": 29584097
    }, {
      "filename": "/Res/oldthemes/Christmas/green_thumb.jpg",
      "start": 29584097,
      "end": 29604495
    }, {
      "filename": "/Res/oldthemes/Christmas/handback.png",
      "start": 29604495,
      "end": 29624569
    }, {
      "filename": "/Res/oldthemes/Christmas/land_thumb.jpg",
      "start": 29624569,
      "end": 29644782
    }, {
      "filename": "/Res/oldthemes/Christmas/menuicons.png",
      "start": 29644782,
      "end": 29669556
    }, {
      "filename": "/Res/oldthemes/Christmas/menuside.png",
      "start": 29669556,
      "end": 29672413
    }, {
      "filename": "/Res/oldthemes/Christmas/menutitle.png",
      "start": 29672413,
      "end": 29699269
    }, {
      "filename": "/Res/oldthemes/Christmas/particles.png",
      "start": 29699269,
      "end": 29714839
    }, {
      "filename": "/Res/oldthemes/Christmas/preview.png",
      "start": 29714839,
      "end": 29750626
    }, {
      "filename": "/Res/oldthemes/Christmas/red_thumb.jpg",
      "start": 29750626,
      "end": 29772022
    }, {
      "filename": "/Res/oldthemes/Christmas/shop.jpg",
      "start": 29772022,
      "end": 29987396
    }, {
      "filename": "/Res/oldthemes/Christmas/shop_aliasing.png",
      "start": 29987396,
      "end": 30043485
    }, {
      "filename": "/Res/oldthemes/Christmas/shop_light.jpg",
      "start": 30043485,
      "end": 30144045
    }, {
      "filename": "/Res/oldthemes/Christmas/spade_ul.png",
      "start": 30144045,
      "end": 30147127
    }, {
      "filename": "/Res/oldthemes/Christmas/spade_ur.png",
      "start": 30147127,
      "end": 30150209
    }, {
      "filename": "/Res/oldthemes/Christmas/themeinfo.txt",
      "start": 30150209,
      "end": 30150221
    }, {
      "filename": "/Res/oldthemes/Christmas/white_thumb.jpg",
      "start": 30150221,
      "end": 30170141
    }, {
      "filename": "/Res/oldthemes/Christmas/wood.png",
      "start": 30170141,
      "end": 30188793
    }, {
      "filename": "/Res/oldthemes/Classic/artifact.jpg",
      "start": 30188793,
      "end": 30201377
    }, {
      "filename": "/Res/oldthemes/Classic/artifact_thumb.jpg",
      "start": 30201377,
      "end": 30202211
    }, {
      "filename": "/Res/oldthemes/Classic/avatar.jpg",
      "start": 30202211,
      "end": 30204084
    }, {
      "filename": "/Res/oldthemes/Classic/avatar1.jpg",
      "start": 30204084,
      "end": 30205101
    }, {
      "filename": "/Res/oldthemes/Classic/avatar2.jpg",
      "start": 30205101,
      "end": 30206090
    }, {
      "filename": "/Res/oldthemes/Classic/avatar3.jpg",
      "start": 30206090,
      "end": 30207085
    }, {
      "filename": "/Res/oldthemes/Classic/avatar4.jpg",
      "start": 30207085,
      "end": 30207993
    }, {
      "filename": "/Res/oldthemes/Classic/avatar5.jpg",
      "start": 30207993,
      "end": 30208965
    }, {
      "filename": "/Res/oldthemes/Classic/avatar6.jpg",
      "start": 30208965,
      "end": 30209845
    }, {
      "filename": "/Res/oldthemes/Classic/awardback.jpg",
      "start": 30209845,
      "end": 30356809
    }, {
      "filename": "/Res/oldthemes/Classic/back.jpg",
      "start": 30356809,
      "end": 30397131
    }, {
      "filename": "/Res/oldthemes/Classic/back_thumb.jpg",
      "start": 30397131,
      "end": 30399836
    }, {
      "filename": "/Res/oldthemes/Classic/backdrop.jpg",
      "start": 30399836,
      "end": 30428683
    }, {
      "filename": "/Res/oldthemes/Classic/baka.jpg",
      "start": 30428683,
      "end": 30429589
    }, {
      "filename": "/Res/oldthemes/Classic/black.jpg",
      "start": 30429589,
      "end": 30444067
    }, {
      "filename": "/Res/oldthemes/Classic/black_thumb.jpg",
      "start": 30444067,
      "end": 30445119
    }, {
      "filename": "/Res/oldthemes/Classic/blue.jpg",
      "start": 30445119,
      "end": 30458512
    }, {
      "filename": "/Res/oldthemes/Classic/blue_thumb.jpg",
      "start": 30458512,
      "end": 30459575
    }, {
      "filename": "/Res/oldthemes/Classic/eviltwin_unlocked.png",
      "start": 30459575,
      "end": 30489020
    }, {
      "filename": "/Res/oldthemes/Classic/f3.dat",
      "start": 30489020,
      "end": 30491068
    }, {
      "filename": "/Res/oldthemes/Classic/f3.png",
      "start": 30491068,
      "end": 30498465
    }, {
      "filename": "/Res/oldthemes/Classic/gold.jpg",
      "start": 30498465,
      "end": 30514590
    }, {
      "filename": "/Res/oldthemes/Classic/gold.png",
      "start": 30514590,
      "end": 30523434
    }, {
      "filename": "/Res/oldthemes/Classic/gold_thumb.jpg",
      "start": 30523434,
      "end": 30525091
    }, {
      "filename": "/Res/oldthemes/Classic/goldglow.png",
      "start": 30525091,
      "end": 30528911
    }, {
      "filename": "/Res/oldthemes/Classic/green.jpg",
      "start": 30528911,
      "end": 30546477
    }, {
      "filename": "/Res/oldthemes/Classic/green_thumb.jpg",
      "start": 30546477,
      "end": 30547378
    }, {
      "filename": "/Res/oldthemes/Classic/handback.png",
      "start": 30547378,
      "end": 30573574
    }, {
      "filename": "/Res/oldthemes/Classic/land.jpg",
      "start": 30573574,
      "end": 30595004
    }, {
      "filename": "/Res/oldthemes/Classic/land_thumb.jpg",
      "start": 30595004,
      "end": 30596160
    }, {
      "filename": "/Res/oldthemes/Classic/magic.dat",
      "start": 30596160,
      "end": 30598208
    }, {
      "filename": "/Res/oldthemes/Classic/magic.png",
      "start": 30598208,
      "end": 30610377
    }, {
      "filename": "/Res/oldthemes/Classic/menuicons.png",
      "start": 30610377,
      "end": 30637526
    }, {
      "filename": "/Res/oldthemes/Classic/menuside.png",
      "start": 30637526,
      "end": 30637677
    }, {
      "filename": "/Res/oldthemes/Classic/menuside2.png",
      "start": 30637677,
      "end": 30638087
    }, {
      "filename": "/Res/oldthemes/Classic/menutitle.png",
      "start": 30638087,
      "end": 30660482
    }, {
      "filename": "/Res/oldthemes/Classic/momir_unlocked.png",
      "start": 30660482,
      "end": 30680010
    }, {
      "filename": "/Res/oldthemes/Classic/phasebar.png",
      "start": 30680010,
      "end": 30703174
    }, {
      "filename": "/Res/oldthemes/Classic/preview.png",
      "start": 30703174,
      "end": 30727628
    }, {
      "filename": "/Res/oldthemes/Classic/randomdeck_unlocked.png",
      "start": 30727628,
      "end": 30750077
    }, {
      "filename": "/Res/oldthemes/Classic/red.jpg",
      "start": 30750077,
      "end": 30771066
    }, {
      "filename": "/Res/oldthemes/Classic/red_thumb.jpg",
      "start": 30771066,
      "end": 30772085
    }, {
      "filename": "/Res/oldthemes/Classic/set_unlocked.png",
      "start": 30772085,
      "end": 30788297
    }, {
      "filename": "/Res/oldthemes/Classic/simon.dat",
      "start": 30788297,
      "end": 30790345
    }, {
      "filename": "/Res/oldthemes/Classic/simon.png",
      "start": 30790345,
      "end": 30793067
    }, {
      "filename": "/Res/oldthemes/Classic/spade_ul.png",
      "start": 30793067,
      "end": 30793476
    }, {
      "filename": "/Res/oldthemes/Classic/spade_ur.png",
      "start": 30793476,
      "end": 30793885
    }, {
      "filename": "/Res/oldthemes/Classic/themeinfo.txt",
      "start": 30793885,
      "end": 30795127
    }, {
      "filename": "/Res/oldthemes/Classic/trophy.png",
      "start": 30795127,
      "end": 30835993
    }, {
      "filename": "/Res/oldthemes/Classic/trophy_prx_eviltwin.png",
      "start": 30835993,
      "end": 30860596
    }, {
      "filename": "/Res/oldthemes/Classic/trophy_prx_handler.png",
      "start": 30860596,
      "end": 30899596
    }, {
      "filename": "/Res/oldthemes/Classic/trophy_prx_rimom.png",
      "start": 30899596,
      "end": 30934611
    }, {
      "filename": "/Res/oldthemes/Classic/trophy_prx_rnddeck.png",
      "start": 30934611,
      "end": 30960854
    }, {
      "filename": "/Res/oldthemes/Classic/trophy_set.png",
      "start": 30960854,
      "end": 31033034
    }, {
      "filename": "/Res/oldthemes/Classic/unlocked.png",
      "start": 31033034,
      "end": 31057856
    }, {
      "filename": "/Res/oldthemes/Classic/white.jpg",
      "start": 31057856,
      "end": 31070909
    }, {
      "filename": "/Res/oldthemes/Classic/white_thumb.jpg",
      "start": 31070909,
      "end": 31071739
    }, {
      "filename": "/Res/oldthemes/Classic/wood.png",
      "start": 31071739,
      "end": 31084621
    }, {
      "filename": "/Res/oldthemes/Gemstones/backdrop_black.jpg",
      "start": 31084621,
      "end": 31132064
    }, {
      "filename": "/Res/oldthemes/Gemstones/backdrop_blue.jpg",
      "start": 31132064,
      "end": 31210391
    }, {
      "filename": "/Res/oldthemes/Gemstones/backdrop_green.jpg",
      "start": 31210391,
      "end": 31262719
    }, {
      "filename": "/Res/oldthemes/Gemstones/backdrop_red.jpg",
      "start": 31262719,
      "end": 31318193
    }, {
      "filename": "/Res/oldthemes/Gemstones/backdrop_white.jpg",
      "start": 31318193,
      "end": 31368472
    }, {
      "filename": "/Res/oldthemes/Gemstones/gold.png",
      "start": 31368472,
      "end": 31371280
    }, {
      "filename": "/Res/oldthemes/Gemstones/goldglow.png",
      "start": 31371280,
      "end": 31374088
    }, {
      "filename": "/Res/oldthemes/Gemstones/handback.png",
      "start": 31374088,
      "end": 31400284
    }, {
      "filename": "/Res/oldthemes/Gemstones/handback_white.png",
      "start": 31400284,
      "end": 31426589
    }, {
      "filename": "/Res/oldthemes/Gemstones/menutitle.png",
      "start": 31426589,
      "end": 31458376
    }, {
      "filename": "/Res/oldthemes/Gemstones/menutitle_black.png",
      "start": 31458376,
      "end": 31483242
    }, {
      "filename": "/Res/oldthemes/Gemstones/menutitle_blue.png",
      "start": 31483242,
      "end": 31509390
    }, {
      "filename": "/Res/oldthemes/Gemstones/menutitle_green.png",
      "start": 31509390,
      "end": 31533191
    }, {
      "filename": "/Res/oldthemes/Gemstones/menutitle_red.png",
      "start": 31533191,
      "end": 31559764
    }, {
      "filename": "/Res/oldthemes/Gemstones/menutitle_white.png",
      "start": 31559764,
      "end": 31583573
    }, {
      "filename": "/Res/oldthemes/Gemstones/phasebar_black.png",
      "start": 31583573,
      "end": 31608436
    }, {
      "filename": "/Res/oldthemes/Gemstones/phasebar_blue.png",
      "start": 31608436,
      "end": 31634839
    }, {
      "filename": "/Res/oldthemes/Gemstones/phasebar_green.png",
      "start": 31634839,
      "end": 31658003
    }, {
      "filename": "/Res/oldthemes/Gemstones/phasebar_red.png",
      "start": 31658003,
      "end": 31684820
    }, {
      "filename": "/Res/oldthemes/Gemstones/phasebar_white.png",
      "start": 31684820,
      "end": 31711199
    }, {
      "filename": "/Res/oldthemes/Gemstones/preview.png",
      "start": 31711199,
      "end": 31772209
    }, {
      "filename": "/Res/oldthemes/Gemstones/style.txt",
      "start": 31772209,
      "end": 31773595
    }, {
      "filename": "/Res/oldthemes/Gemstones/themeinfo.txt",
      "start": 31773595,
      "end": 31773795
    }, {
      "filename": "/Res/oldthemes/Gemstones/wood_black.png",
      "start": 31773795,
      "end": 31794887
    }, {
      "filename": "/Res/oldthemes/Gemstones/wood_blue.png",
      "start": 31794887,
      "end": 31828768
    }, {
      "filename": "/Res/oldthemes/Gemstones/wood_green.png",
      "start": 31828768,
      "end": 31857653
    }, {
      "filename": "/Res/oldthemes/Gemstones/wood_red.png",
      "start": 31857653,
      "end": 31883095
    }, {
      "filename": "/Res/oldthemes/Gemstones/wood_white.png",
      "start": 31883095,
      "end": 31909037
    }, {
      "filename": "/Res/oldthemes/Green/back.jpg",
      "start": 31909037,
      "end": 31934988
    }, {
      "filename": "/Res/oldthemes/Green/back_thumb.jpg",
      "start": 31934988,
      "end": 31937213
    }, {
      "filename": "/Res/oldthemes/Green/backdrop.jpg",
      "start": 31937213,
      "end": 31974512
    }, {
      "filename": "/Res/oldthemes/Green/preview.png",
      "start": 31974512,
      "end": 32024198
    }, {
      "filename": "/Res/oldthemes/Green/themeinfo.txt",
      "start": 32024198,
      "end": 32024201
    }, {
      "filename": "/Res/oldthemes/Inverted/manablack.psi",
      "start": 32024201,
      "end": 32024329
    }, {
      "filename": "/Res/oldthemes/Inverted/manablue.psi",
      "start": 32024329,
      "end": 32024457
    }, {
      "filename": "/Res/oldthemes/Inverted/managreen.psi",
      "start": 32024457,
      "end": 32024585
    }, {
      "filename": "/Res/oldthemes/Inverted/manared.psi",
      "start": 32024585,
      "end": 32024713
    }, {
      "filename": "/Res/oldthemes/Inverted/manawhite.psi",
      "start": 32024713,
      "end": 32024841
    }, {
      "filename": "/Res/oldthemes/Inverted/menuicons.png",
      "start": 32024841,
      "end": 32051974
    }, {
      "filename": "/Res/oldthemes/Inverted/menutitle.png",
      "start": 32051974,
      "end": 32073971
    }, {
      "filename": "/Res/oldthemes/Inverted/particle1.psi",
      "start": 32073971,
      "end": 32074099
    }, {
      "filename": "/Res/oldthemes/Inverted/particle2.psi",
      "start": 32074099,
      "end": 32074227
    }, {
      "filename": "/Res/oldthemes/Inverted/particle3.psi",
      "start": 32074227,
      "end": 32074355
    }, {
      "filename": "/Res/oldthemes/Inverted/particle4.psi",
      "start": 32074355,
      "end": 32074483
    }, {
      "filename": "/Res/oldthemes/Inverted/particle5.psi",
      "start": 32074483,
      "end": 32074611
    }, {
      "filename": "/Res/oldthemes/Inverted/preview.png",
      "start": 32074611,
      "end": 32098375
    }, {
      "filename": "/Res/oldthemes/Inverted/themeinfo.txt",
      "start": 32098375,
      "end": 32098477
    }, {
      "filename": "/Res/oldthemes/White Shrine/back.jpg",
      "start": 32098477,
      "end": 32123252
    }, {
      "filename": "/Res/oldthemes/White Shrine/back_thumb.JPG",
      "start": 32123252,
      "end": 32125326
    }, {
      "filename": "/Res/oldthemes/White Shrine/backdrop.JPG",
      "start": 32125326,
      "end": 32150401
    }, {
      "filename": "/Res/oldthemes/White Shrine/handback.png",
      "start": 32150401,
      "end": 32173215
    }, {
      "filename": "/Res/oldthemes/White Shrine/preview.png",
      "start": 32173215,
      "end": 32226005
    }, {
      "filename": "/Res/oldthemes/White Shrine/themeinfo.txt",
      "start": 32226005,
      "end": 32226011
    }, {
      "filename": "/Res/oldthemes/White Shrine/wood.png",
      "start": 32226011,
      "end": 32236740
    }, {
      "filename": "/Res/oldthemes/readme.txt",
      "start": 32236740,
      "end": 32236766
    }, {
      "filename": "/Res/packs/artifact_booster.txt",
      "start": 32236766,
      "end": 32237478
    }, {
      "filename": "/Res/packs/black_booster.txt",
      "start": 32237478,
      "end": 32238187
    }, {
      "filename": "/Res/packs/blue_booster.txt",
      "start": 32238187,
      "end": 32238895
    }, {
      "filename": "/Res/packs/elf_pack.txt",
      "start": 32238895,
      "end": 32239629
    }, {
      "filename": "/Res/packs/goblin_pack.txt",
      "start": 32239629,
      "end": 32240369
    }, {
      "filename": "/Res/packs/green_booster.txt",
      "start": 32240369,
      "end": 32241078
    }, {
      "filename": "/Res/packs/lotto_pack.txt",
      "start": 32241078,
      "end": 32241956
    }, {
      "filename": "/Res/packs/mage_pack.txt",
      "start": 32241956,
      "end": 32242745
    }, {
      "filename": "/Res/packs/red_booster.txt",
      "start": 32242745,
      "end": 32243452
    }, {
      "filename": "/Res/packs/soldier_pack.txt",
      "start": 32243452,
      "end": 32244237
    }, {
      "filename": "/Res/packs/white_booster.txt",
      "start": 32244237,
      "end": 32244946
    }, {
      "filename": "/Res/player/options.orig.txt",
      "start": 32244946,
      "end": 32245082
    }, {
      "filename": "/Res/player/premade/deck1.txt",
      "start": 32245082,
      "end": 32245556
    }, {
      "filename": "/Res/rules/Blitzkrieg.txt",
      "start": 32245556,
      "end": 32247863
    }, {
      "filename": "/Res/rules/Commander.txt",
      "start": 32247863,
      "end": 32253628
    }, {
      "filename": "/Res/rules/awards.dat",
      "start": 32253628,
      "end": 32257043
    }, {
      "filename": "/Res/rules/classic.txt",
      "start": 32257043,
      "end": 32257742
    }, {
      "filename": "/Res/rules/falseGod.txt",
      "start": 32257742,
      "end": 32258055
    }, {
      "filename": "/Res/rules/hermit.txt",
      "start": 32258055,
      "end": 32260057
    }, {
      "filename": "/Res/rules/horde.txt",
      "start": 32260057,
      "end": 32260971
    }, {
      "filename": "/Res/rules/modrules.xml",
      "start": 32260971,
      "end": 32264186
    }, {
      "filename": "/Res/rules/momir.txt",
      "start": 32264186,
      "end": 32264304
    }, {
      "filename": "/Res/rules/morinfen.txt",
      "start": 32264304,
      "end": 32264477
    }, {
      "filename": "/Res/rules/mtg.txt",
      "start": 32264477,
      "end": 32269332
    }, {
      "filename": "/Res/rules/paradise.txt",
      "start": 32269332,
      "end": 32269922
    }, {
      "filename": "/Res/rules/random1.txt",
      "start": 32269922,
      "end": 32270040
    }, {
      "filename": "/Res/rules/random2.txt",
      "start": 32270040,
      "end": 32270159
    }, {
      "filename": "/Res/rules/random3.txt",
      "start": 32270159,
      "end": 32270278
    }, {
      "filename": "/Res/rules/random5.txt",
      "start": 32270278,
      "end": 32270869
    }, {
      "filename": "/Res/rules/randomCommander.txt",
      "start": 32270869,
      "end": 32272311
    }, {
      "filename": "/Res/rules/randomCommanderFromFile.txt",
      "start": 32272311,
      "end": 32272434
    }, {
      "filename": "/Res/rules/setLimited.txt",
      "start": 32272434,
      "end": 32272557
    }, {
      "filename": "/Res/rules/stonehewer.txt",
      "start": 32272557,
      "end": 32272711
    }, {
      "filename": "/Res/rules/story.txt",
      "start": 32272711,
      "end": 32272758
    }, {
      "filename": "/Res/rules/testsuite.txt",
      "start": 32272758,
      "end": 32272801
    }, {
      "filename": "/Res/rules/titania.txt",
      "start": 32272801,
      "end": 32273202
    }, {
      "filename": "/Res/sets/10E/_cards.dat",
      "start": 32273202,
      "end": 32297446
    }, {
      "filename": "/Res/sets/2ED/_cards.dat",
      "start": 32297446,
      "end": 32315314
    }, {
      "filename": "/Res/sets/2X2/_cards.dat",
      "start": 32315314,
      "end": 32354041
    }, {
      "filename": "/Res/sets/2XM/_cards.dat",
      "start": 32354041,
      "end": 32381376
    }, {
      "filename": "/Res/sets/4ED/_cards.dat",
      "start": 32381376,
      "end": 32404252
    }, {
      "filename": "/Res/sets/5DN/_cards.dat",
      "start": 32404252,
      "end": 32415009
    }, {
      "filename": "/Res/sets/5ED/_cards.dat",
      "start": 32415009,
      "end": 32442215
    }, {
      "filename": "/Res/sets/6ED/_cards.dat",
      "start": 32442215,
      "end": 32463805
    }, {
      "filename": "/Res/sets/7ED/_cards.dat",
      "start": 32463805,
      "end": 32485368
    }, {
      "filename": "/Res/sets/8ED/_cards.dat",
      "start": 32485368,
      "end": 32507325
    }, {
      "filename": "/Res/sets/9ED/_cards.dat",
      "start": 32507325,
      "end": 32529451
    }, {
      "filename": "/Res/sets/A25/_cards.dat",
      "start": 32529451,
      "end": 32545681
    }, {
      "filename": "/Res/sets/AER/_cards.dat",
      "start": 32545681,
      "end": 32558806
    }, {
      "filename": "/Res/sets/AFC/_cards.dat",
      "start": 32558806,
      "end": 32577921
    }, {
      "filename": "/Res/sets/AFR/_cards.dat",
      "start": 32577921,
      "end": 32606126
    }, {
      "filename": "/Res/sets/AKH/_cards.dat",
      "start": 32606126,
      "end": 32625001
    }, {
      "filename": "/Res/sets/AKR/_cards.dat",
      "start": 32625001,
      "end": 32647230
    }, {
      "filename": "/Res/sets/ALA/_cards.dat",
      "start": 32647230,
      "end": 32663351
    }, {
      "filename": "/Res/sets/ALL/_cards.dat",
      "start": 32663351,
      "end": 32675929
    }, {
      "filename": "/Res/sets/ANA/_cards.dat",
      "start": 32675929,
      "end": 32679190
    }, {
      "filename": "/Res/sets/ANB/_cards.dat",
      "start": 32679190,
      "end": 32687007
    }, {
      "filename": "/Res/sets/APC/_cards.dat",
      "start": 32687007,
      "end": 32696126
    }, {
      "filename": "/Res/sets/ARB/_cards.dat",
      "start": 32696126,
      "end": 32705828
    }, {
      "filename": "/Res/sets/ARC/_cards.dat",
      "start": 32705828,
      "end": 32715503
    }, {
      "filename": "/Res/sets/ARN/_cards.dat",
      "start": 32715503,
      "end": 32721070
    }, {
      "filename": "/Res/sets/ATH/_cards.dat",
      "start": 32721070,
      "end": 32726759
    }, {
      "filename": "/Res/sets/ATQ/_cards.dat",
      "start": 32726759,
      "end": 32733053
    }, {
      "filename": "/Res/sets/AVN/_cards.dat",
      "start": 32733053,
      "end": 32738259
    }, {
      "filename": "/Res/sets/AVR/_cards.dat",
      "start": 32738259,
      "end": 32754301
    }, {
      "filename": "/Res/sets/BBD/_cards.dat",
      "start": 32754301,
      "end": 32770933
    }, {
      "filename": "/Res/sets/BFZ/_cards.dat",
      "start": 32770933,
      "end": 32790194
    }, {
      "filename": "/Res/sets/BIG/_cards.dat",
      "start": 32790194,
      "end": 32796253
    }, {
      "filename": "/Res/sets/BLB/_cards.dat",
      "start": 32796253,
      "end": 32822462
    }, {
      "filename": "/Res/sets/BLC/_cards.dat",
      "start": 32822462,
      "end": 32846295
    }, {
      "filename": "/Res/sets/BNG/_cards.dat",
      "start": 32846295,
      "end": 32857512
    }, {
      "filename": "/Res/sets/BOK/_cards.dat",
      "start": 32857512,
      "end": 32868795
    }, {
      "filename": "/Res/sets/BRB/_cards.dat",
      "start": 32868795,
      "end": 32877034
    }, {
      "filename": "/Res/sets/BRC/_cards.dat",
      "start": 32877034,
      "end": 32892013
    }, {
      "filename": "/Res/sets/BRO/_cards.dat",
      "start": 32892013,
      "end": 32920387
    }, {
      "filename": "/Res/sets/BRR/_cards.dat",
      "start": 32920387,
      "end": 32929003
    }, {
      "filename": "/Res/sets/BTD/_cards.dat",
      "start": 32929003,
      "end": 32934595
    }, {
      "filename": "/Res/sets/BVC/_cards.dat",
      "start": 32934595,
      "end": 32939609
    }, {
      "filename": "/Res/sets/C13/_cards.dat",
      "start": 32939609,
      "end": 32962693
    }, {
      "filename": "/Res/sets/C14/_cards.dat",
      "start": 32962693,
      "end": 32984841
    }, {
      "filename": "/Res/sets/C15/_cards.dat",
      "start": 32984841,
      "end": 33007250
    }, {
      "filename": "/Res/sets/C16/_cards.dat",
      "start": 33007250,
      "end": 33030334
    }, {
      "filename": "/Res/sets/C17/_cards.dat",
      "start": 33030334,
      "end": 33050715
    }, {
      "filename": "/Res/sets/C18/_cards.dat",
      "start": 33050715,
      "end": 33070816
    }, {
      "filename": "/Res/sets/C19/_cards.dat",
      "start": 33070816,
      "end": 33090719
    }, {
      "filename": "/Res/sets/C20/_cards.dat",
      "start": 33090719,
      "end": 33113967
    }, {
      "filename": "/Res/sets/C21/_cards.dat",
      "start": 33113967,
      "end": 33141283
    }, {
      "filename": "/Res/sets/CC1/_cards.dat",
      "start": 33141283,
      "end": 33141985
    }, {
      "filename": "/Res/sets/CC2/_cards.dat",
      "start": 33141985,
      "end": 33142861
    }, {
      "filename": "/Res/sets/CFX/_cards.dat",
      "start": 33142861,
      "end": 33152427
    }, {
      "filename": "/Res/sets/CHK/_cards.dat",
      "start": 33152427,
      "end": 33173217
    }, {
      "filename": "/Res/sets/CHR/_cards.dat",
      "start": 33173217,
      "end": 33180986
    }, {
      "filename": "/Res/sets/CLB/_cards.dat",
      "start": 33180986,
      "end": 33243112
    }, {
      "filename": "/Res/sets/CLU/_cards.dat",
      "start": 33243112,
      "end": 33261438
    }, {
      "filename": "/Res/sets/CM1/_cards.dat",
      "start": 33261438,
      "end": 33262714
    }, {
      "filename": "/Res/sets/CM2/_cards.dat",
      "start": 33262714,
      "end": 33282939
    }, {
      "filename": "/Res/sets/CMA/_cards.dat",
      "start": 33282939,
      "end": 33303586
    }, {
      "filename": "/Res/sets/CMD/_cards.dat",
      "start": 33303586,
      "end": 33323968
    }, {
      "filename": "/Res/sets/CMM/_cards.dat",
      "start": 33323968,
      "end": 33403339
    }, {
      "filename": "/Res/sets/CMR/_cards.dat",
      "start": 33403339,
      "end": 33454075
    }, {
      "filename": "/Res/sets/CN2/_cards.dat",
      "start": 33454075,
      "end": 33468672
    }, {
      "filename": "/Res/sets/CNS/_cards.dat",
      "start": 33468672,
      "end": 33483268
    }, {
      "filename": "/Res/sets/CSP/_cards.dat",
      "start": 33483268,
      "end": 33493455
    }, {
      "filename": "/Res/sets/DBL/_cards.dat",
      "start": 33493455,
      "end": 33541083
    }, {
      "filename": "/Res/sets/DDN/_cards.dat",
      "start": 33541083,
      "end": 33546543
    }, {
      "filename": "/Res/sets/DDR/_cards.dat",
      "start": 33546543,
      "end": 33551498
    }, {
      "filename": "/Res/sets/DDS/_cards.dat",
      "start": 33551498,
      "end": 33555776
    }, {
      "filename": "/Res/sets/DDT/_cards.dat",
      "start": 33555776,
      "end": 33559943
    }, {
      "filename": "/Res/sets/DDU/_cards.dat",
      "start": 33559943,
      "end": 33564994
    }, {
      "filename": "/Res/sets/DFT/_cards.dat",
      "start": 33564994,
      "end": 33601029
    }, {
      "filename": "/Res/sets/DGM/_cards.dat",
      "start": 33601029,
      "end": 33611657
    }, {
      "filename": "/Res/sets/DIS/_cards.dat",
      "start": 33611657,
      "end": 33623606
    }, {
      "filename": "/Res/sets/DKA/_cards.dat",
      "start": 33623606,
      "end": 33635030
    }, {
      "filename": "/Res/sets/DKA/booster.txt",
      "start": 33635030,
      "end": 33635719
    }, {
      "filename": "/Res/sets/DM/_cards.dat",
      "start": 33635719,
      "end": 33639328
    }, {
      "filename": "/Res/sets/DMC/_cards.dat",
      "start": 33639328,
      "end": 33654364
    }, {
      "filename": "/Res/sets/DMR/_cards.dat",
      "start": 33654364,
      "end": 33684940
    }, {
      "filename": "/Res/sets/DMU/_cards.dat",
      "start": 33684940,
      "end": 33714459
    }, {
      "filename": "/Res/sets/DOM/_cards.dat",
      "start": 33714459,
      "end": 33733052
    }, {
      "filename": "/Res/sets/DPA/_cards.dat",
      "start": 33733052,
      "end": 33740377
    }, {
      "filename": "/Res/sets/DRC/_cards.dat",
      "start": 33740377,
      "end": 33752723
    }, {
      "filename": "/Res/sets/DRK/_cards.dat",
      "start": 33752723,
      "end": 33759981
    }, {
      "filename": "/Res/sets/DSC/_cards.dat",
      "start": 33759981,
      "end": 33785117
    }, {
      "filename": "/Res/sets/DSK/_cards.dat",
      "start": 33785117,
      "end": 33813738
    }, {
      "filename": "/Res/sets/DST/_cards.dat",
      "start": 33813738,
      "end": 33824391
    }, {
      "filename": "/Res/sets/DTK/_cards.dat",
      "start": 33824391,
      "end": 33841771
    }, {
      "filename": "/Res/sets/DTK/booster.txt",
      "start": 33841771,
      "end": 33842463
    }, {
      "filename": "/Res/sets/DVD/_cards.dat",
      "start": 33842463,
      "end": 33846466
    }, {
      "filename": "/Res/sets/E01/_cards.dat",
      "start": 33846466,
      "end": 33853463
    }, {
      "filename": "/Res/sets/E02/_cards.dat",
      "start": 33853463,
      "end": 33856611
    }, {
      "filename": "/Res/sets/ELD/_cards.dat",
      "start": 33856611,
      "end": 33878516
    }, {
      "filename": "/Res/sets/EMA/_cards.dat",
      "start": 33878516,
      "end": 33894627
    }, {
      "filename": "/Res/sets/EMN/_cards.dat",
      "start": 33894627,
      "end": 33909665
    }, {
      "filename": "/Res/sets/EVE/_cards.dat",
      "start": 33909665,
      "end": 33921556
    }, {
      "filename": "/Res/sets/EVG/_cards.dat",
      "start": 33921556,
      "end": 33925657
    }, {
      "filename": "/Res/sets/EVK/_cards.dat",
      "start": 33925657,
      "end": 33929953
    }, {
      "filename": "/Res/sets/EVT/_cards.dat",
      "start": 33929953,
      "end": 33935094
    }, {
      "filename": "/Res/sets/EXO/_cards.dat",
      "start": 33935094,
      "end": 33943965
    }, {
      "filename": "/Res/sets/EXP/_cards.dat",
      "start": 33943965,
      "end": 33946920
    }, {
      "filename": "/Res/sets/FDN/_cards.dat",
      "start": 33946920,
      "end": 33995166
    }, {
      "filename": "/Res/sets/FEM/_cards.dat",
      "start": 33995166,
      "end": 34006810
    }, {
      "filename": "/Res/sets/FRF/_cards.dat",
      "start": 34006810,
      "end": 34019054
    }, {
      "filename": "/Res/sets/FRF/booster.txt",
      "start": 34019054,
      "end": 34019742
    }, {
      "filename": "/Res/sets/FUT/_cards.dat",
      "start": 34019742,
      "end": 34031770
    }, {
      "filename": "/Res/sets/FVD/_cards.dat",
      "start": 34031770,
      "end": 34032867
    }, {
      "filename": "/Res/sets/FVE/_cards.dat",
      "start": 34032867,
      "end": 34033896
    }, {
      "filename": "/Res/sets/FVL/_cards.dat",
      "start": 34033896,
      "end": 34035059
    }, {
      "filename": "/Res/sets/FVR/_cards.dat",
      "start": 34035059,
      "end": 34036108
    }, {
      "filename": "/Res/sets/GK1/_cards.dat",
      "start": 34036108,
      "end": 34044447
    }, {
      "filename": "/Res/sets/GK2/_cards.dat",
      "start": 34044447,
      "end": 34053163
    }, {
      "filename": "/Res/sets/GN2/_cards.dat",
      "start": 34053163,
      "end": 34057782
    }, {
      "filename": "/Res/sets/GNT/_cards.dat",
      "start": 34057782,
      "end": 34062202
    }, {
      "filename": "/Res/sets/GPT/_cards.dat",
      "start": 34062202,
      "end": 34072950
    }, {
      "filename": "/Res/sets/GRN/_cards.dat",
      "start": 34072950,
      "end": 34090950
    }, {
      "filename": "/Res/sets/GS1/_cards.dat",
      "start": 34090950,
      "end": 34093703
    }, {
      "filename": "/Res/sets/GTC/_cards.dat",
      "start": 34093703,
      "end": 34110065
    }, {
      "filename": "/Res/sets/GVL/_cards.dat",
      "start": 34110065,
      "end": 34114118
    }, {
      "filename": "/Res/sets/H17/_cards.dat",
      "start": 34114118,
      "end": 34114555
    }, {
      "filename": "/Res/sets/H1R/_cards.dat",
      "start": 34114555,
      "end": 34117544
    }, {
      "filename": "/Res/sets/HA1/_cards.dat",
      "start": 34117544,
      "end": 34119049
    }, {
      "filename": "/Res/sets/HA2/_cards.dat",
      "start": 34119049,
      "end": 34120926
    }, {
      "filename": "/Res/sets/HA3/_cards.dat",
      "start": 34120926,
      "end": 34123076
    }, {
      "filename": "/Res/sets/HA4/_cards.dat",
      "start": 34123076,
      "end": 34125156
    }, {
      "filename": "/Res/sets/HA5/_cards.dat",
      "start": 34125156,
      "end": 34126999
    }, {
      "filename": "/Res/sets/HML/_cards.dat",
      "start": 34126999,
      "end": 34135597
    }, {
      "filename": "/Res/sets/HOP/_cards.dat",
      "start": 34135597,
      "end": 34146311
    }, {
      "filename": "/Res/sets/HOU/_cards.dat",
      "start": 34146311,
      "end": 34160132
    }, {
      "filename": "/Res/sets/HTR/_cards.dat",
      "start": 34160132,
      "end": 34160512
    }, {
      "filename": "/Res/sets/HTR17/_cards.dat",
      "start": 34160512,
      "end": 34160849
    }, {
      "filename": "/Res/sets/HTR18/_cards.dat",
      "start": 34160849,
      "end": 34161378
    }, {
      "filename": "/Res/sets/HTR19/_cards.dat",
      "start": 34161378,
      "end": 34162022
    }, {
      "filename": "/Res/sets/HVM/_cards.dat",
      "start": 34162022,
      "end": 34167245
    }, {
      "filename": "/Res/sets/ICE/_cards.dat",
      "start": 34167245,
      "end": 34190735
    }, {
      "filename": "/Res/sets/IKO/_cards.dat",
      "start": 34190735,
      "end": 34210787
    }, {
      "filename": "/Res/sets/IMA/_cards.dat",
      "start": 34210787,
      "end": 34227531
    }, {
      "filename": "/Res/sets/INR/_cards.dat",
      "start": 34227531,
      "end": 34265216
    }, {
      "filename": "/Res/sets/INV/_cards.dat",
      "start": 34265216,
      "end": 34287148
    }, {
      "filename": "/Res/sets/ISD/_cards.dat",
      "start": 34287148,
      "end": 34305806
    }, {
      "filename": "/Res/sets/IVG/_cards.dat",
      "start": 34305806,
      "end": 34311612
    }, {
      "filename": "/Res/sets/J21/_cards.dat",
      "start": 34311612,
      "end": 34340558
    }, {
      "filename": "/Res/sets/J22/_cards.dat",
      "start": 34340558,
      "end": 34402853
    }, {
      "filename": "/Res/sets/J25/_cards.dat",
      "start": 34402853,
      "end": 34454412
    }, {
      "filename": "/Res/sets/JMP/_cards.dat",
      "start": 34454412,
      "end": 34488851
    }, {
      "filename": "/Res/sets/JOU/_cards.dat",
      "start": 34488851,
      "end": 34499953
    }, {
      "filename": "/Res/sets/JOU/booster.txt",
      "start": 34499953,
      "end": 34500644
    }, {
      "filename": "/Res/sets/JUD/_cards.dat",
      "start": 34500644,
      "end": 34509802
    }, {
      "filename": "/Res/sets/JVC/_cards.dat",
      "start": 34509802,
      "end": 34513762
    }, {
      "filename": "/Res/sets/JVV/_cards.dat",
      "start": 34513762,
      "end": 34519419
    }, {
      "filename": "/Res/sets/KHC/_cards.dat",
      "start": 34519419,
      "end": 34528454
    }, {
      "filename": "/Res/sets/KHM/_cards.dat",
      "start": 34528454,
      "end": 34560168
    }, {
      "filename": "/Res/sets/KLD/_cards.dat",
      "start": 34560168,
      "end": 34578489
    }, {
      "filename": "/Res/sets/KLR/_cards.dat",
      "start": 34578489,
      "end": 34600288
    }, {
      "filename": "/Res/sets/KTK/_cards.dat",
      "start": 34600288,
      "end": 34617793
    }, {
      "filename": "/Res/sets/KTK/booster.txt",
      "start": 34617793,
      "end": 34618483
    }, {
      "filename": "/Res/sets/KVD/_cards.dat",
      "start": 34618483,
      "end": 34623787
    }, {
      "filename": "/Res/sets/LCC/_cards.dat",
      "start": 34623787,
      "end": 34649280
    }, {
      "filename": "/Res/sets/LCI/_cards.dat",
      "start": 34649280,
      "end": 34680859
    }, {
      "filename": "/Res/sets/LEA/_cards.dat",
      "start": 34680859,
      "end": 34698223
    }, {
      "filename": "/Res/sets/LEB/_cards.dat",
      "start": 34698223,
      "end": 34716094
    }, {
      "filename": "/Res/sets/LEG/_cards.dat",
      "start": 34716094,
      "end": 34735294
    }, {
      "filename": "/Res/sets/LGN/_cards.dat",
      "start": 34735294,
      "end": 34744705
    }, {
      "filename": "/Res/sets/LRW/_cards.dat",
      "start": 34744705,
      "end": 34764363
    }, {
      "filename": "/Res/sets/LTC/_cards.dat",
      "start": 34764363,
      "end": 34802867
    }, {
      "filename": "/Res/sets/LTR/_cards.dat",
      "start": 34802867,
      "end": 34853722
    }, {
      "filename": "/Res/sets/M10/_cards.dat",
      "start": 34853722,
      "end": 34869458
    }, {
      "filename": "/Res/sets/M11/_cards.dat",
      "start": 34869458,
      "end": 34885336
    }, {
      "filename": "/Res/sets/M12/_cards.dat",
      "start": 34885336,
      "end": 34901249
    }, {
      "filename": "/Res/sets/M13/_cards.dat",
      "start": 34901249,
      "end": 34917238
    }, {
      "filename": "/Res/sets/M14/_cards.dat",
      "start": 34917238,
      "end": 34933270
    }, {
      "filename": "/Res/sets/M15/_cards.dat",
      "start": 34933270,
      "end": 34951878
    }, {
      "filename": "/Res/sets/M19/_cards.dat",
      "start": 34951878,
      "end": 34972332
    }, {
      "filename": "/Res/sets/M20/_cards.dat",
      "start": 34972332,
      "end": 34994865
    }, {
      "filename": "/Res/sets/M21/_cards.dat",
      "start": 34994865,
      "end": 35022105
    }, {
      "filename": "/Res/sets/M3C/_cards.dat",
      "start": 35022105,
      "end": 35047386
    }, {
      "filename": "/Res/sets/MAT/_cards.dat",
      "start": 35047386,
      "end": 35063538
    }, {
      "filename": "/Res/sets/MB1/_cards.dat",
      "start": 35063538,
      "end": 35179660
    }, {
      "filename": "/Res/sets/MBS/_cards.dat",
      "start": 35179660,
      "end": 35189725
    }, {
      "filename": "/Res/sets/MD1/_cards.dat",
      "start": 35189725,
      "end": 35191550
    }, {
      "filename": "/Res/sets/ME1/_cards.dat",
      "start": 35191550,
      "end": 35203901
    }, {
      "filename": "/Res/sets/ME2/_cards.dat",
      "start": 35203901,
      "end": 35219622
    }, {
      "filename": "/Res/sets/ME3/_cards.dat",
      "start": 35219622,
      "end": 35234421
    }, {
      "filename": "/Res/sets/ME4/_cards.dat",
      "start": 35234421,
      "end": 35251454
    }, {
      "filename": "/Res/sets/MED/_cards.dat",
      "start": 35251454,
      "end": 35253248
    }, {
      "filename": "/Res/sets/MH1/_cards.dat",
      "start": 35253248,
      "end": 35270102
    }, {
      "filename": "/Res/sets/MH2/_cards.dat",
      "start": 35270102,
      "end": 35304033
    }, {
      "filename": "/Res/sets/MH3/_cards.dat",
      "start": 35304033,
      "end": 35339025
    }, {
      "filename": "/Res/sets/MIC/_cards.dat",
      "start": 35339025,
      "end": 35353959
    }, {
      "filename": "/Res/sets/MID/_cards.dat",
      "start": 35353959,
      "end": 35384775
    }, {
      "filename": "/Res/sets/MIR/_cards.dat",
      "start": 35384775,
      "end": 35406325
    }, {
      "filename": "/Res/sets/MKC/_cards.dat",
      "start": 35406325,
      "end": 35429964
    }, {
      "filename": "/Res/sets/MKM/_cards.dat",
      "start": 35429964,
      "end": 35459272
    }, {
      "filename": "/Res/sets/MM2/_cards.dat",
      "start": 35459272,
      "end": 35475510
    }, {
      "filename": "/Res/sets/MM3/_cards.dat",
      "start": 35475510,
      "end": 35491743
    }, {
      "filename": "/Res/sets/MMA/_cards.dat",
      "start": 35491743,
      "end": 35506746
    }, {
      "filename": "/Res/sets/MOC/_cards.dat",
      "start": 35506746,
      "end": 35542883
    }, {
      "filename": "/Res/sets/MOM/_cards.dat",
      "start": 35542883,
      "end": 35574621
    }, {
      "filename": "/Res/sets/MOR/_cards.dat",
      "start": 35574621,
      "end": 35584581
    }, {
      "filename": "/Res/sets/MP2/_cards.dat",
      "start": 35584581,
      "end": 35588068
    }, {
      "filename": "/Res/sets/MPS/_cards.dat",
      "start": 35588068,
      "end": 35591702
    }, {
      "filename": "/Res/sets/MRD/_cards.dat",
      "start": 35591702,
      "end": 35610908
    }, {
      "filename": "/Res/sets/MRQ/_cards.dat",
      "start": 35610908,
      "end": 35632704
    }, {
      "filename": "/Res/sets/MUL/_cards.dat",
      "start": 35632704,
      "end": 35637552
    }, {
      "filename": "/Res/sets/NCC/_cards.dat",
      "start": 35637552,
      "end": 35662280
    }, {
      "filename": "/Res/sets/NEC/_cards.dat",
      "start": 35662280,
      "end": 35675896
    }, {
      "filename": "/Res/sets/NEO/_cards.dat",
      "start": 35675896,
      "end": 35717262
    }, {
      "filename": "/Res/sets/NMS/_cards.dat",
      "start": 35717262,
      "end": 35726344
    }, {
      "filename": "/Res/sets/NPH/_cards.dat",
      "start": 35726344,
      "end": 35737795
    }, {
      "filename": "/Res/sets/ODY/_cards.dat",
      "start": 35737795,
      "end": 35759589
    }, {
      "filename": "/Res/sets/OGW/_cards.dat",
      "start": 35759589,
      "end": 35771969
    }, {
      "filename": "/Res/sets/ONC/_cards.dat",
      "start": 35771969,
      "end": 35786392
    }, {
      "filename": "/Res/sets/ONE/_cards.dat",
      "start": 35786392,
      "end": 35816143
    }, {
      "filename": "/Res/sets/ONS/_cards.dat",
      "start": 35816143,
      "end": 35838284
    }, {
      "filename": "/Res/sets/ORI/_cards.dat",
      "start": 35838284,
      "end": 35857536
    }, {
      "filename": "/Res/sets/OTC/_cards.dat",
      "start": 35857536,
      "end": 35880217
    }, {
      "filename": "/Res/sets/OTJ/_cards.dat",
      "start": 35880217,
      "end": 35905373
    }, {
      "filename": "/Res/sets/OTP/_cards.dat",
      "start": 35905373,
      "end": 35910569
    }, {
      "filename": "/Res/sets/P02/_cards.dat",
      "start": 35910569,
      "end": 35920678
    }, {
      "filename": "/Res/sets/PAL00/_cards.dat",
      "start": 35920678,
      "end": 35921416
    }, {
      "filename": "/Res/sets/PAL01/_cards.dat",
      "start": 35921416,
      "end": 35922220
    }, {
      "filename": "/Res/sets/PAL02/_cards.dat",
      "start": 35922220,
      "end": 35922626
    }, {
      "filename": "/Res/sets/PAL03/_cards.dat",
      "start": 35922626,
      "end": 35923202
    }, {
      "filename": "/Res/sets/PAL04/_cards.dat",
      "start": 35923202,
      "end": 35924153
    }, {
      "filename": "/Res/sets/PAL05/_cards.dat",
      "start": 35924153,
      "end": 35924742
    }, {
      "filename": "/Res/sets/PAL06/_cards.dat",
      "start": 35924742,
      "end": 35925374
    }, {
      "filename": "/Res/sets/PAL99/_cards.dat",
      "start": 35925374,
      "end": 35926012
    }, {
      "filename": "/Res/sets/PARL/_cards.dat",
      "start": 35926012,
      "end": 35926513
    }, {
      "filename": "/Res/sets/PC2/_cards.dat",
      "start": 35926513,
      "end": 35936503
    }, {
      "filename": "/Res/sets/PCA/_cards.dat",
      "start": 35936503,
      "end": 35946498
    }, {
      "filename": "/Res/sets/PCY/_cards.dat",
      "start": 35946498,
      "end": 35955616
    }, {
      "filename": "/Res/sets/PD2/_cards.dat",
      "start": 35955616,
      "end": 35957909
    }, {
      "filename": "/Res/sets/PD3/_cards.dat",
      "start": 35957909,
      "end": 35959896
    }, {
      "filename": "/Res/sets/PDP10/_cards.dat",
      "start": 35959896,
      "end": 35960219
    }, {
      "filename": "/Res/sets/PDP11/_cards.dat",
      "start": 35960219,
      "end": 35960525
    }, {
      "filename": "/Res/sets/PDP12/_cards.dat",
      "start": 35960525,
      "end": 35960841
    }, {
      "filename": "/Res/sets/PDP13/_cards.dat",
      "start": 35960841,
      "end": 35961161
    }, {
      "filename": "/Res/sets/PDP14/_cards.dat",
      "start": 35961161,
      "end": 35961414
    }, {
      "filename": "/Res/sets/PDS/_cards.dat",
      "start": 35961414,
      "end": 35964105
    }, {
      "filename": "/Res/sets/PGRU/_cards.dat",
      "start": 35964105,
      "end": 35964477
    }, {
      "filename": "/Res/sets/PHPR/_cards.dat",
      "start": 35964477,
      "end": 35964968
    }, {
      "filename": "/Res/sets/PI13/_cards.dat",
      "start": 35964968,
      "end": 35965379
    }, {
      "filename": "/Res/sets/PI14/_cards.dat",
      "start": 35965379,
      "end": 35965654
    }, {
      "filename": "/Res/sets/PIDW/_cards.dat",
      "start": 35965654,
      "end": 35966314
    }, {
      "filename": "/Res/sets/PLC/_cards.dat",
      "start": 35966314,
      "end": 35977108
    }, {
      "filename": "/Res/sets/PLG21/_cards.dat",
      "start": 35977108,
      "end": 35977610
    }, {
      "filename": "/Res/sets/PLIST/_cards.dat",
      "start": 35977610,
      "end": 35999336
    }, {
      "filename": "/Res/sets/PLS/_cards.dat",
      "start": 35999336,
      "end": 36008696
    }, {
      "filename": "/Res/sets/PMPS/_cards.dat",
      "start": 36008696,
      "end": 36009917
    }, {
      "filename": "/Res/sets/PMPS06/_cards.dat",
      "start": 36009917,
      "end": 36010310
    }, {
      "filename": "/Res/sets/PMPS07/_cards.dat",
      "start": 36010310,
      "end": 36010703
    }, {
      "filename": "/Res/sets/PMPS08/_cards.dat",
      "start": 36010703,
      "end": 36011168
    }, {
      "filename": "/Res/sets/PMPS09/_cards.dat",
      "start": 36011168,
      "end": 36011561
    }, {
      "filename": "/Res/sets/PMPS10/_cards.dat",
      "start": 36011561,
      "end": 36011954
    }, {
      "filename": "/Res/sets/PMPS11/_cards.dat",
      "start": 36011954,
      "end": 36012347
    }, {
      "filename": "/Res/sets/POR/_cards.dat",
      "start": 36012347,
      "end": 36025827
    }, {
      "filename": "/Res/sets/PRM/_cards.dat",
      "start": 36025827,
      "end": 36107767
    }, {
      "filename": "/Res/sets/PS11/_cards.dat",
      "start": 36107767,
      "end": 36122379
    }, {
      "filename": "/Res/sets/PSAL/_cards.dat",
      "start": 36122379,
      "end": 36168408
    }, {
      "filename": "/Res/sets/PTK/_cards.dat",
      "start": 36168408,
      "end": 36180116
    }, {
      "filename": "/Res/sets/PUMA/_cards.dat",
      "start": 36180116,
      "end": 36182888
    }, {
      "filename": "/Res/sets/PVC/_cards.dat",
      "start": 36182888,
      "end": 36187741
    }, {
      "filename": "/Res/sets/PZ1/_cards.dat",
      "start": 36187741,
      "end": 36198402
    }, {
      "filename": "/Res/sets/PZ2/_cards.dat",
      "start": 36198402,
      "end": 36219086
    }, {
      "filename": "/Res/sets/Q06/_cards.dat",
      "start": 36219086,
      "end": 36219861
    }, {
      "filename": "/Res/sets/RAV/_cards.dat",
      "start": 36219861,
      "end": 36239452
    }, {
      "filename": "/Res/sets/REX/_cards.dat",
      "start": 36239452,
      "end": 36241683
    }, {
      "filename": "/Res/sets/RIX/_cards.dat",
      "start": 36241683,
      "end": 36255978
    }, {
      "filename": "/Res/sets/RNA/_cards.dat",
      "start": 36255978,
      "end": 36274057
    }, {
      "filename": "/Res/sets/ROE/_cards.dat",
      "start": 36274057,
      "end": 36290119
    }, {
      "filename": "/Res/sets/RTR/_cards.dat",
      "start": 36290119,
      "end": 36307812
    }, {
      "filename": "/Res/sets/RV/_cards.dat",
      "start": 36307812,
      "end": 36326259
    }, {
      "filename": "/Res/sets/RVR/_cards.dat",
      "start": 36326259,
      "end": 36356913
    }, {
      "filename": "/Res/sets/S00/_cards.dat",
      "start": 36356913,
      "end": 36360438
    }, {
      "filename": "/Res/sets/S99/_cards.dat",
      "start": 36360438,
      "end": 36371050
    }, {
      "filename": "/Res/sets/SCG/_cards.dat",
      "start": 36371050,
      "end": 36380279
    }, {
      "filename": "/Res/sets/SHM/_cards.dat",
      "start": 36380279,
      "end": 36399811
    }, {
      "filename": "/Res/sets/SIR/_cards.dat",
      "start": 36399811,
      "end": 36423742
    }, {
      "filename": "/Res/sets/SIS/_cards.dat",
      "start": 36423742,
      "end": 36429687
    }, {
      "filename": "/Res/sets/SLD/_cards.dat",
      "start": 36429687,
      "end": 36438514
    }, {
      "filename": "/Res/sets/SNC/_cards.dat",
      "start": 36438514,
      "end": 36468989
    }, {
      "filename": "/Res/sets/SOI/_cards.dat",
      "start": 36468989,
      "end": 36490909
    }, {
      "filename": "/Res/sets/SOK/_cards.dat",
      "start": 36490909,
      "end": 36502330
    }, {
      "filename": "/Res/sets/SOM/_cards.dat",
      "start": 36502330,
      "end": 36518488
    }, {
      "filename": "/Res/sets/SPG/_cards.dat",
      "start": 36518488,
      "end": 36522962
    }, {
      "filename": "/Res/sets/SS1/_cards.dat",
      "start": 36522962,
      "end": 36523586
    }, {
      "filename": "/Res/sets/SS2/_cards.dat",
      "start": 36523586,
      "end": 36524211
    }, {
      "filename": "/Res/sets/SS3/_cards.dat",
      "start": 36524211,
      "end": 36524920
    }, {
      "filename": "/Res/sets/STA/_cards.dat",
      "start": 36524920,
      "end": 36529009
    }, {
      "filename": "/Res/sets/STH/_cards.dat",
      "start": 36529009,
      "end": 36537860
    }, {
      "filename": "/Res/sets/STX/_cards.dat",
      "start": 36537860,
      "end": 36565652
    }, {
      "filename": "/Res/sets/SVT/_cards.dat",
      "start": 36565652,
      "end": 36570814
    }, {
      "filename": "/Res/sets/TD0/_cards.dat",
      "start": 36570814,
      "end": 36583432
    }, {
      "filename": "/Res/sets/TD2/_cards.dat",
      "start": 36583432,
      "end": 36589391
    }, {
      "filename": "/Res/sets/TDC/_cards.dat",
      "start": 36589391,
      "end": 36616803
    }, {
      "filename": "/Res/sets/TDM/_cards.dat",
      "start": 36616803,
      "end": 36645587
    }, {
      "filename": "/Res/sets/THB/_cards.dat",
      "start": 36645587,
      "end": 36666053
    }, {
      "filename": "/Res/sets/THS/_cards.dat",
      "start": 36666053,
      "end": 36682435
    }, {
      "filename": "/Res/sets/TMP/_cards.dat",
      "start": 36682435,
      "end": 36703784
    }, {
      "filename": "/Res/sets/TOR/_cards.dat",
      "start": 36703784,
      "end": 36712917
    }, {
      "filename": "/Res/sets/TPR/_cards.dat",
      "start": 36712917,
      "end": 36729743
    }, {
      "filename": "/Res/sets/TSB/_cards.dat",
      "start": 36729743,
      "end": 36737527
    }, {
      "filename": "/Res/sets/TSP/_cards.dat",
      "start": 36737527,
      "end": 36757045
    }, {
      "filename": "/Res/sets/TSP/booster.txt",
      "start": 36757045,
      "end": 36757743
    }, {
      "filename": "/Res/sets/TSR/_cards.dat",
      "start": 36757743,
      "end": 36786357
    }, {
      "filename": "/Res/sets/UDS/_cards.dat",
      "start": 36786357,
      "end": 36795374
    }, {
      "filename": "/Res/sets/UGIN/_cards.dat",
      "start": 36795374,
      "end": 36797187
    }, {
      "filename": "/Res/sets/UGL/_cards.dat",
      "start": 36797187,
      "end": 36802755
    }, {
      "filename": "/Res/sets/ULG/_cards.dat",
      "start": 36802755,
      "end": 36811788
    }, {
      "filename": "/Res/sets/UMA/_cards.dat",
      "start": 36811788,
      "end": 36828452
    }, {
      "filename": "/Res/sets/UND/_cards.dat",
      "start": 36828452,
      "end": 36835094
    }, {
      "filename": "/Res/sets/UNH/_cards.dat",
      "start": 36835094,
      "end": 36844195
    }, {
      "filename": "/Res/sets/USG/_cards.dat",
      "start": 36844195,
      "end": 36865481
    }, {
      "filename": "/Res/sets/UST/_cards.dat",
      "start": 36865481,
      "end": 36883258
    }, {
      "filename": "/Res/sets/V12/_cards.dat",
      "start": 36883258,
      "end": 36884342
    }, {
      "filename": "/Res/sets/V13/_cards.dat",
      "start": 36884342,
      "end": 36885760
    }, {
      "filename": "/Res/sets/V14/_cards.dat",
      "start": 36885760,
      "end": 36886818
    }, {
      "filename": "/Res/sets/V15/_cards.dat",
      "start": 36886818,
      "end": 36887957
    }, {
      "filename": "/Res/sets/V16/_cards.dat",
      "start": 36887957,
      "end": 36889084
    }, {
      "filename": "/Res/sets/V17/_cards.dat",
      "start": 36889084,
      "end": 36891255
    }, {
      "filename": "/Res/sets/VIS/_cards.dat",
      "start": 36891255,
      "end": 36901598
    }, {
      "filename": "/Res/sets/VMA/_cards.dat",
      "start": 36901598,
      "end": 36922409
    }, {
      "filename": "/Res/sets/VOC/_cards.dat",
      "start": 36922409,
      "end": 36936622
    }, {
      "filename": "/Res/sets/VOW/_cards.dat",
      "start": 36936622,
      "end": 36972333
    }, {
      "filename": "/Res/sets/VVK/_cards.dat",
      "start": 36972333,
      "end": 36977318
    }, {
      "filename": "/Res/sets/W16/_cards.dat",
      "start": 36977318,
      "end": 36978435
    }, {
      "filename": "/Res/sets/W17/_cards.dat",
      "start": 36978435,
      "end": 36980448
    }, {
      "filename": "/Res/sets/WAR/_cards.dat",
      "start": 36980448,
      "end": 36998831
    }, {
      "filename": "/Res/sets/WOC/_cards.dat",
      "start": 36998831,
      "end": 37009437
    }, {
      "filename": "/Res/sets/WOE/_cards.dat",
      "start": 37009437,
      "end": 37036280
    }, {
      "filename": "/Res/sets/WOT/_cards.dat",
      "start": 37036280,
      "end": 37041701
    }, {
      "filename": "/Res/sets/WTH/_cards.dat",
      "start": 37041701,
      "end": 37052069
    }, {
      "filename": "/Res/sets/WWK/_cards.dat",
      "start": 37052069,
      "end": 37061933
    }, {
      "filename": "/Res/sets/XLN/_cards.dat",
      "start": 37061933,
      "end": 37081816
    }, {
      "filename": "/Res/sets/YMID/_cards.dat",
      "start": 37081816,
      "end": 37086215
    }, {
      "filename": "/Res/sets/ZEN/_cards.dat",
      "start": 37086215,
      "end": 37103526
    }, {
      "filename": "/Res/sets/ZNC/_cards.dat",
      "start": 37103526,
      "end": 37113576
    }, {
      "filename": "/Res/sets/ZNE/_cards.dat",
      "start": 37113576,
      "end": 37115651
    }, {
      "filename": "/Res/sets/ZNR/_cards.dat",
      "start": 37115651,
      "end": 37145806
    }, {
      "filename": "/Res/sets/ZVE/_cards.dat",
      "start": 37145806,
      "end": 37150803
    }, {
      "filename": "/Res/sets/artifact.jpg",
      "start": 37150803,
      "end": 37161762
    }, {
      "filename": "/Res/sets/artifact_thumb.jpg",
      "start": 37161762,
      "end": 37162623
    }, {
      "filename": "/Res/sets/back.jpg",
      "start": 37162623,
      "end": 37184396
    }, {
      "filename": "/Res/sets/back_thumb.jpg",
      "start": 37184396,
      "end": 37185818
    }, {
      "filename": "/Res/sets/black.jpg",
      "start": 37185818,
      "end": 37196186
    }, {
      "filename": "/Res/sets/black_thumb.jpg",
      "start": 37196186,
      "end": 37197103
    }, {
      "filename": "/Res/sets/blue.jpg",
      "start": 37197103,
      "end": 37208507
    }, {
      "filename": "/Res/sets/blue_thumb.jpg",
      "start": 37208507,
      "end": 37209492
    }, {
      "filename": "/Res/sets/gold.jpg",
      "start": 37209492,
      "end": 37221573
    }, {
      "filename": "/Res/sets/gold_thumb.jpg",
      "start": 37221573,
      "end": 37222535
    }, {
      "filename": "/Res/sets/green.jpg",
      "start": 37222535,
      "end": 37233741
    }, {
      "filename": "/Res/sets/green_thumb.jpg",
      "start": 37233741,
      "end": 37234634
    }, {
      "filename": "/Res/sets/land.jpg",
      "start": 37234634,
      "end": 37245949
    }, {
      "filename": "/Res/sets/land_thumb.jpg",
      "start": 37245949,
      "end": 37246864
    }, {
      "filename": "/Res/sets/morph.jpg",
      "start": 37246864,
      "end": 37248286
    }, {
      "filename": "/Res/sets/primitives/_macros.txt",
      "start": 37248286,
      "end": 37277195
    }, {
      "filename": "/Res/sets/primitives/borderline.txt",
      "start": 37277195,
      "end": 44923231
    }, {
      "filename": "/Res/sets/primitives/mtg.txt",
      "start": 44923231,
      "end": 49811497
    }, {
      "filename": "/Res/sets/primitives/planeswalkers.txt",
      "start": 49811497,
      "end": 50211899
    }, {
      "filename": "/Res/sets/primitives/unsupported.txt",
      "start": 50211899,
      "end": 50766850
    }, {
      "filename": "/Res/sets/red.jpg",
      "start": 50766850,
      "end": 50778565
    }, {
      "filename": "/Res/sets/red_thumb.jpg",
      "start": 50778565,
      "end": 50779573
    }, {
      "filename": "/Res/sets/scheme_todo.dat",
      "start": 50779573,
      "end": 50791157
    }, {
      "filename": "/Res/sets/white.jpg",
      "start": 50791157,
      "end": 50802096
    }, {
      "filename": "/Res/sets/white_thumb.jpg",
      "start": 50802096,
      "end": 50802861
    }, {
      "filename": "/Res/settings/options.orig.txt",
      "start": 50802861,
      "end": 50802878
    }, {
      "filename": "/Res/sound/README.txt",
      "start": 50802878,
      "end": 50803045
    }, {
      "filename": "/Res/sound/Track0.mp3",
      "start": 50803045,
      "end": 53258764
    }, {
      "filename": "/Res/sound/Track1.mp3",
      "start": 53258764,
      "end": 55748024
    }, {
      "filename": "/Res/sound/ai_baka_music.mp3",
      "start": 55748024,
      "end": 57443266
    }, {
      "filename": "/Res/sound/sfx/README.txt",
      "start": 57443266,
      "end": 57443636
    }, {
      "filename": "/Res/sound/sfx/artifact.wav",
      "start": 57443636,
      "end": 57495858
    }, {
      "filename": "/Res/sound/sfx/bear.wav",
      "start": 57495858,
      "end": 57540912
    }, {
      "filename": "/Res/sound/sfx/beast.wav",
      "start": 57540912,
      "end": 57603374
    }, {
      "filename": "/Res/sound/sfx/bonus.wav",
      "start": 57603374,
      "end": 57765164
    }, {
      "filename": "/Res/sound/sfx/cat.wav",
      "start": 57765164,
      "end": 57848106
    }, {
      "filename": "/Res/sound/sfx/chain.wav",
      "start": 57848106,
      "end": 57952506
    }, {
      "filename": "/Res/sound/sfx/creature.wav",
      "start": 57952506,
      "end": 57987320
    }, {
      "filename": "/Res/sound/sfx/dragon.wav",
      "start": 57987320,
      "end": 58078454
    }, {
      "filename": "/Res/sound/sfx/enchantment.wav",
      "start": 58078454,
      "end": 58190068
    }, {
      "filename": "/Res/sound/sfx/faerie.wav",
      "start": 58190068,
      "end": 58211570
    }, {
      "filename": "/Res/sound/sfx/flying.wav",
      "start": 58211570,
      "end": 58290416
    }, {
      "filename": "/Res/sound/sfx/goblin.wav",
      "start": 58290416,
      "end": 58338542
    }, {
      "filename": "/Res/sound/sfx/graveyard.wav",
      "start": 58338542,
      "end": 58452204
    }, {
      "filename": "/Res/sound/sfx/human.wav",
      "start": 58452204,
      "end": 58489066
    }, {
      "filename": "/Res/sound/sfx/imp.wav",
      "start": 58489066,
      "end": 58583272
    }, {
      "filename": "/Res/sound/sfx/instant.wav",
      "start": 58583272,
      "end": 58617062
    }, {
      "filename": "/Res/sound/sfx/knight.wav",
      "start": 58617062,
      "end": 58639588
    }, {
      "filename": "/Res/sound/sfx/mana.wav",
      "start": 58639588,
      "end": 58673378
    }, {
      "filename": "/Res/sound/sfx/sorcery.wav",
      "start": 58673378,
      "end": 58721504
    }, {
      "filename": "/Res/sound/sfx/troll.wav",
      "start": 58721504,
      "end": 58769630
    }, {
      "filename": "/Res/sound/sfx/tutorial.wav",
      "start": 58769630,
      "end": 58803430
    }, {
      "filename": "/Res/sound/sfx/vampire.wav",
      "start": 58803430,
      "end": 58873060
    }, {
      "filename": "/Res/sound/sfx/wurm.wav",
      "start": 58873060,
      "end": 58960098
    }, {
      "filename": "/Res/sound/sfx/zombie.wav",
      "start": 58960098,
      "end": 59002080
    }, {
      "filename": "/Res/test/Alluring_Scent.txt",
      "start": 59002080,
      "end": 59002713
    }, {
      "filename": "/Res/test/Amugaba.txt",
      "start": 59002713,
      "end": 59003005
    }, {
      "filename": "/Res/test/Angel_of_Vitality.txt",
      "start": 59003005,
      "end": 59003440
    }, {
      "filename": "/Res/test/Angel_of_Vitality_2.txt",
      "start": 59003440,
      "end": 59003837
    }, {
      "filename": "/Res/test/Angel_of_Vitality_3.txt",
      "start": 59003837,
      "end": 59004285
    }, {
      "filename": "/Res/test/Apex_Hawks_MULTIKICKER.txt",
      "start": 59004285,
      "end": 59005027
    }, {
      "filename": "/Res/test/Armillary_Sphere.txt",
      "start": 59005027,
      "end": 59005575
    }, {
      "filename": "/Res/test/Armillary_Sphere2.txt",
      "start": 59005575,
      "end": 59006128
    }, {
      "filename": "/Res/test/Auriok_Sunchaser_ASLONGAS_1.txt",
      "start": 59006128,
      "end": 59006935
    }, {
      "filename": "/Res/test/Auriok_Sunchaser_ASLONGAS_2.txt",
      "start": 59006935,
      "end": 59007608
    }, {
      "filename": "/Res/test/Auriok_Sunchaser_ASLONGAS_BUG.txt",
      "start": 59007608,
      "end": 59008511
    }, {
      "filename": "/Res/test/Blink.txt",
      "start": 59008511,
      "end": 59009043
    }, {
      "filename": "/Res/test/Blink_and_X_counters.txt",
      "start": 59009043,
      "end": 59009642
    }, {
      "filename": "/Res/test/CDA#1.txt",
      "start": 59009642,
      "end": 59010483
    }, {
      "filename": "/Res/test/CDA#2.txt",
      "start": 59010483,
      "end": 59011226
    }, {
      "filename": "/Res/test/Call_to_Heel_1.txt",
      "start": 59011226,
      "end": 59011566
    }, {
      "filename": "/Res/test/Call_to_Heel_2.txt",
      "start": 59011566,
      "end": 59011906
    }, {
      "filename": "/Res/test/Charge_Across_the_Araba.txt",
      "start": 59011906,
      "end": 59012392
    }, {
      "filename": "/Res/test/Contagion_Clasp.txt",
      "start": 59012392,
      "end": 59013174
    }, {
      "filename": "/Res/test/Covetous_Dragon_ASLONGAS_3.txt",
      "start": 59013174,
      "end": 59013693
    }, {
      "filename": "/Res/test/Covetous_Dragon_ASLONGAS_4.txt",
      "start": 59013693,
      "end": 59014137
    }, {
      "filename": "/Res/test/Distorting_Wake.txt",
      "start": 59014137,
      "end": 59014532
    }, {
      "filename": "/Res/test/Distorting_Wake2.txt",
      "start": 59014532,
      "end": 59014978
    }, {
      "filename": "/Res/test/Doran.txt",
      "start": 59014978,
      "end": 59015454
    }, {
      "filename": "/Res/test/Emperor Crocodile aslongas while tag 2.txt",
      "start": 59015454,
      "end": 59015720
    }, {
      "filename": "/Res/test/Emperor Crocodile aslongas while tag.txt",
      "start": 59015720,
      "end": 59016061
    }, {
      "filename": "/Res/test/ExchangeController.txt",
      "start": 59016061,
      "end": 59016583
    }, {
      "filename": "/Res/test/Faceless_Butcher.txt",
      "start": 59016583,
      "end": 59017241
    }, {
      "filename": "/Res/test/Frogmite.txt",
      "start": 59017241,
      "end": 59017618
    }, {
      "filename": "/Res/test/Glimmervoid-ASLONGAS 2.txt",
      "start": 59017618,
      "end": 59017860
    }, {
      "filename": "/Res/test/Glimmervoid.txt",
      "start": 59017860,
      "end": 59018121
    }, {
      "filename": "/Res/test/Glimmervoid_ASLONGAS&TRIGGER.txt",
      "start": 59018121,
      "end": 59018382
    }, {
      "filename": "/Res/test/Gravebane_Zombie.txt",
      "start": 59018382,
      "end": 59018911
    }, {
      "filename": "/Res/test/Keeper_of_the_Beasts.txt",
      "start": 59018911,
      "end": 59019418
    }, {
      "filename": "/Res/test/Keeper_of_the_Beasts2.txt",
      "start": 59019418,
      "end": 59019989
    }, {
      "filename": "/Res/test/Kor_Spiritdancer.txt",
      "start": 59019989,
      "end": 59020531
    }, {
      "filename": "/Res/test/Lethargy_Trap.txt",
      "start": 59020531,
      "end": 59021124
    }, {
      "filename": "/Res/test/Lethargy_Trap2.txt",
      "start": 59021124,
      "end": 59021783
    }, {
      "filename": "/Res/test/Living_Death.txt",
      "start": 59021783,
      "end": 59022289
    }, {
      "filename": "/Res/test/Mimics#1.txt",
      "start": 59022289,
      "end": 59022838
    }, {
      "filename": "/Res/test/Mimics#2.txt",
      "start": 59022838,
      "end": 59023348
    }, {
      "filename": "/Res/test/Morph#1.txt",
      "start": 59023348,
      "end": 59023732
    }, {
      "filename": "/Res/test/Morph#2.txt",
      "start": 59023732,
      "end": 59024231
    }, {
      "filename": "/Res/test/Morph#3.txt",
      "start": 59024231,
      "end": 59024781
    }, {
      "filename": "/Res/test/Morph#4.txt",
      "start": 59024781,
      "end": 59025354
    }, {
      "filename": "/Res/test/Morph#5.txt",
      "start": 59025354,
      "end": 59025802
    }, {
      "filename": "/Res/test/Mortician_Beetle.txt",
      "start": 59025802,
      "end": 59026123
    }, {
      "filename": "/Res/test/Multicolor.txt",
      "start": 59026123,
      "end": 59026616
    }, {
      "filename": "/Res/test/Nevinyrrals_Disk.txt",
      "start": 59026616,
      "end": 59026924
    }, {
      "filename": "/Res/test/Nevinyrrals_Disk2.txt",
      "start": 59026924,
      "end": 59027285
    }, {
      "filename": "/Res/test/Nim_Devourer.txt",
      "start": 59027285,
      "end": 59027636
    }, {
      "filename": "/Res/test/Nyxathid.txt",
      "start": 59027636,
      "end": 59028091
    }, {
      "filename": "/Res/test/Oak_Street_Innkeeper.txt",
      "start": 59028091,
      "end": 59028577
    }, {
      "filename": "/Res/test/OneDozenEyes.txt",
      "start": 59028577,
      "end": 59029041
    }, {
      "filename": "/Res/test/Oracle_of_Nectars.txt",
      "start": 59029041,
      "end": 59029387
    }, {
      "filename": "/Res/test/Oriss_Samite_Guardian.txt",
      "start": 59029387,
      "end": 59029729
    }, {
      "filename": "/Res/test/PTInstant.txt",
      "start": 59029729,
      "end": 59030252
    }, {
      "filename": "/Res/test/PT_M15_errata.txt",
      "start": 59030252,
      "end": 59031135
    }, {
      "filename": "/Res/test/PT_M15_errata2.txt",
      "start": 59031135,
      "end": 59031762
    }, {
      "filename": "/Res/test/PTswitch.txt",
      "start": 59031762,
      "end": 59032534
    }, {
      "filename": "/Res/test/Pain_Magnification.txt",
      "start": 59032534,
      "end": 59033131
    }, {
      "filename": "/Res/test/Quillspike.txt",
      "start": 59033131,
      "end": 59033662
    }, {
      "filename": "/Res/test/Rack_and_Ruin.txt",
      "start": 59033662,
      "end": 59034015
    }, {
      "filename": "/Res/test/Rack_and_Ruin2.txt",
      "start": 59034015,
      "end": 59034457
    }, {
      "filename": "/Res/test/Raka_Sanctuary.txt",
      "start": 59034457,
      "end": 59035123
    }, {
      "filename": "/Res/test/Raka_Sanctuary2.txt",
      "start": 59035123,
      "end": 59035786
    }, {
      "filename": "/Res/test/Raka_Sanctuary3.txt",
      "start": 59035786,
      "end": 59036487
    }, {
      "filename": "/Res/test/Rending_Vines.txt",
      "start": 59036487,
      "end": 59036976
    }, {
      "filename": "/Res/test/Rending_Vines2.txt",
      "start": 59036976,
      "end": 59037492
    }, {
      "filename": "/Res/test/Replenish.txt",
      "start": 59037492,
      "end": 59038213
    }, {
      "filename": "/Res/test/SPIRITLINK_keyword#1.txt",
      "start": 59038213,
      "end": 59038780
    }, {
      "filename": "/Res/test/SPIRITLINK_keyword#2.txt",
      "start": 59038780,
      "end": 59039487
    }, {
      "filename": "/Res/test/SPIRITLINK_keyword#3.txt",
      "start": 59039487,
      "end": 59040509
    }, {
      "filename": "/Res/test/Savra_Queen_of_the_Golgari.txt",
      "start": 59040509,
      "end": 59040864
    }, {
      "filename": "/Res/test/Shifting_Sliver_i936.txt",
      "start": 59040864,
      "end": 59041318
    }, {
      "filename": "/Res/test/Show_and_Tell.txt",
      "start": 59041318,
      "end": 59041651
    }, {
      "filename": "/Res/test/Sphere_of_Resistance.txt",
      "start": 59041651,
      "end": 59042026
    }, {
      "filename": "/Res/test/Taunting_Elf.txt",
      "start": 59042026,
      "end": 59042394
    }, {
      "filename": "/Res/test/Timely_Reinforcements.txt",
      "start": 59042394,
      "end": 59043058
    }, {
      "filename": "/Res/test/TirelessGraf.txt",
      "start": 59043058,
      "end": 59043742
    }, {
      "filename": "/Res/test/TirelessTracker.txt",
      "start": 59043742,
      "end": 59044260
    }, {
      "filename": "/Res/test/Winds_of_Rath.txt",
      "start": 59044260,
      "end": 59044695
    }, {
      "filename": "/Res/test/Zombie_Infestation.txt",
      "start": 59044695,
      "end": 59045038
    }, {
      "filename": "/Res/test/[at]Vampired#1.txt",
      "start": 59045038,
      "end": 59045677
    }, {
      "filename": "/Res/test/_tests.txt",
      "start": 59045677,
      "end": 59061771
    }, {
      "filename": "/Res/test/abyssal_hunter_POWERSTRIKE.txt",
      "start": 59061771,
      "end": 59062174
    }, {
      "filename": "/Res/test/abyssal_nocturnus.txt",
      "start": 59062174,
      "end": 59062763
    }, {
      "filename": "/Res/test/academy_rector.txt",
      "start": 59062763,
      "end": 59063051
    }, {
      "filename": "/Res/test/accelerated_mutation.txt",
      "start": 59063051,
      "end": 59063574
    }, {
      "filename": "/Res/test/act_of_treason.txt",
      "start": 59063574,
      "end": 59064092
    }, {
      "filename": "/Res/test/adarkar_valkyrie.txt",
      "start": 59064092,
      "end": 59064707
    }, {
      "filename": "/Res/test/aegis_of_the_meek.txt",
      "start": 59064707,
      "end": 59065352
    }, {
      "filename": "/Res/test/aether_flash.txt",
      "start": 59065352,
      "end": 59065566
    }, {
      "filename": "/Res/test/aether_mutation.txt",
      "start": 59065566,
      "end": 59065924
    }, {
      "filename": "/Res/test/afflict.txt",
      "start": 59065924,
      "end": 59066364
    }, {
      "filename": "/Res/test/ageless_entity.txt",
      "start": 59066364,
      "end": 59066862
    }, {
      "filename": "/Res/test/ai/goblin_artillery.txt",
      "start": 59066862,
      "end": 59067233
    }, {
      "filename": "/Res/test/ai/proliferate_simple.txt",
      "start": 59067233,
      "end": 59067541
    }, {
      "filename": "/Res/test/akron_legionnaire.txt",
      "start": 59067541,
      "end": 59067921
    }, {
      "filename": "/Res/test/alabaster_dragon.txt",
      "start": 59067921,
      "end": 59068141
    }, {
      "filename": "/Res/test/alabaster_leech.txt",
      "start": 59068141,
      "end": 59068438
    }, {
      "filename": "/Res/test/alabaster_leech2.txt",
      "start": 59068438,
      "end": 59068875
    }, {
      "filename": "/Res/test/alluring_siren.txt",
      "start": 59068875,
      "end": 59069229
    }, {
      "filename": "/Res/test/anarchy.txt",
      "start": 59069229,
      "end": 59069532
    }, {
      "filename": "/Res/test/ancestors_chosen.txt",
      "start": 59069532,
      "end": 59069904
    }, {
      "filename": "/Res/test/ancient_ooze.txt",
      "start": 59069904,
      "end": 59070334
    }, {
      "filename": "/Res/test/angelic_chorus_TOUGHNESSLIFEGAIN.txt",
      "start": 59070334,
      "end": 59070781
    }, {
      "filename": "/Res/test/angry_mob1.txt",
      "start": 59070781,
      "end": 59071184
    }, {
      "filename": "/Res/test/angry_mob2.txt",
      "start": 59071184,
      "end": 59071712
    }, {
      "filename": "/Res/test/angry_mob3.txt",
      "start": 59071712,
      "end": 59072193
    }, {
      "filename": "/Res/test/angry_mob4.txt",
      "start": 59072193,
      "end": 59072777
    }, {
      "filename": "/Res/test/angry_mob4b.txt",
      "start": 59072777,
      "end": 59073423
    }, {
      "filename": "/Res/test/angry_mob5.txt",
      "start": 59073423,
      "end": 59073926
    }, {
      "filename": "/Res/test/angry_mob7.txt",
      "start": 59073926,
      "end": 59074488
    }, {
      "filename": "/Res/test/animal_boneyard.txt",
      "start": 59074488,
      "end": 59074937
    }, {
      "filename": "/Res/test/animate_artifact.txt",
      "start": 59074937,
      "end": 59075326
    }, {
      "filename": "/Res/test/animate_artifact2.txt",
      "start": 59075326,
      "end": 59075743
    }, {
      "filename": "/Res/test/animate_dead.txt",
      "start": 59075743,
      "end": 59076006
    }, {
      "filename": "/Res/test/animate_dead2.txt",
      "start": 59076006,
      "end": 59076508
    }, {
      "filename": "/Res/test/animate_dead3.txt",
      "start": 59076508,
      "end": 59076868
    }, {
      "filename": "/Res/test/animated_legendaries1_i221.txt",
      "start": 59076868,
      "end": 59077527
    }, {
      "filename": "/Res/test/ankh_of_mishra.txt",
      "start": 59077527,
      "end": 59078052
    }, {
      "filename": "/Res/test/arcanis_the_omnipotent.txt",
      "start": 59078052,
      "end": 59078430
    }, {
      "filename": "/Res/test/arcanis_the_omnipotent2.txt",
      "start": 59078430,
      "end": 59078902
    }, {
      "filename": "/Res/test/arcbound.txt",
      "start": 59078902,
      "end": 59079468
    }, {
      "filename": "/Res/test/ardakar_wastes.txt",
      "start": 59079468,
      "end": 59079678
    }, {
      "filename": "/Res/test/ardent_soldier.txt",
      "start": 59079678,
      "end": 59080065
    }, {
      "filename": "/Res/test/argothian_enchantress.txt",
      "start": 59080065,
      "end": 59080403
    }, {
      "filename": "/Res/test/armadillo_cloak.txt",
      "start": 59080403,
      "end": 59080898
    }, {
      "filename": "/Res/test/ascendant_evincar.txt",
      "start": 59080898,
      "end": 59081188
    }, {
      "filename": "/Res/test/ascendant_evincar2.txt",
      "start": 59081188,
      "end": 59081478
    }, {
      "filename": "/Res/test/ascendant_evincar3.txt",
      "start": 59081478,
      "end": 59081748
    }, {
      "filename": "/Res/test/ashen_firebeast.txt",
      "start": 59081748,
      "end": 59082246
    }, {
      "filename": "/Res/test/ashen_firebeast2.txt",
      "start": 59082246,
      "end": 59082586
    }, {
      "filename": "/Res/test/aura_mutation.txt",
      "start": 59082586,
      "end": 59083104
    }, {
      "filename": "/Res/test/auriok_bladewarden_POWERPUMPBOTH.txt",
      "start": 59083104,
      "end": 59083659
    }, {
      "filename": "/Res/test/avarice_totem.txt",
      "start": 59083659,
      "end": 59083995
    }, {
      "filename": "/Res/test/avatar_of_woe1.txt",
      "start": 59083995,
      "end": 59084741
    }, {
      "filename": "/Res/test/avatar_of_woe2.txt",
      "start": 59084741,
      "end": 59085477
    }, {
      "filename": "/Res/test/aven_riftwatcher.txt",
      "start": 59085477,
      "end": 59085700
    }, {
      "filename": "/Res/test/aven_riftwatcher2.txt",
      "start": 59085700,
      "end": 59085890
    }, {
      "filename": "/Res/test/aysen_bureaucrats.txt",
      "start": 59085890,
      "end": 59086409
    }, {
      "filename": "/Res/test/balduvian_conjurer.txt",
      "start": 59086409,
      "end": 59086960
    }, {
      "filename": "/Res/test/baneslayer_angel.txt",
      "start": 59086960,
      "end": 59087307
    }, {
      "filename": "/Res/test/baneslayer_angel2.txt",
      "start": 59087307,
      "end": 59087666
    }, {
      "filename": "/Res/test/barbed_shocker.txt",
      "start": 59087666,
      "end": 59088260
    }, {
      "filename": "/Res/test/barbed_sliver.txt",
      "start": 59088260,
      "end": 59088616
    }, {
      "filename": "/Res/test/basal_sliver.txt",
      "start": 59088616,
      "end": 59088877
    }, {
      "filename": "/Res/test/beacon_of_creation.txt",
      "start": 59088877,
      "end": 59089276
    }, {
      "filename": "/Res/test/beacon_of_destruction.txt",
      "start": 59089276,
      "end": 59089652
    }, {
      "filename": "/Res/test/beacon_of_unrest.txt",
      "start": 59089652,
      "end": 59089938
    }, {
      "filename": "/Res/test/behemoth_sledge.txt",
      "start": 59089938,
      "end": 59090317
    }, {
      "filename": "/Res/test/behemoth_sledge2.txt",
      "start": 59090317,
      "end": 59090771
    }, {
      "filename": "/Res/test/behemoth_sledge3.txt",
      "start": 59090771,
      "end": 59091219
    }, {
      "filename": "/Res/test/behemoth_sledge4.txt",
      "start": 59091219,
      "end": 59091837
    }, {
      "filename": "/Res/test/behemoth_sledge5.txt",
      "start": 59091837,
      "end": 59092168
    }, {
      "filename": "/Res/test/belligerent_hatchling.txt",
      "start": 59092168,
      "end": 59092565
    }, {
      "filename": "/Res/test/benalish_knight.txt",
      "start": 59092565,
      "end": 59092993
    }, {
      "filename": "/Res/test/berserk1.txt",
      "start": 59092993,
      "end": 59093575
    }, {
      "filename": "/Res/test/berserk2.txt",
      "start": 59093575,
      "end": 59094025
    }, {
      "filename": "/Res/test/biorhythm.txt",
      "start": 59094025,
      "end": 59094401
    }, {
      "filename": "/Res/test/black_market.txt",
      "start": 59094401,
      "end": 59094736
    }, {
      "filename": "/Res/test/black_vise.txt",
      "start": 59094736,
      "end": 59095109
    }, {
      "filename": "/Res/test/blade_ofthe_bloodchief.txt",
      "start": 59095109,
      "end": 59095651
    }, {
      "filename": "/Res/test/blessed_wind.txt",
      "start": 59095651,
      "end": 59095915
    }, {
      "filename": "/Res/test/blessed_wine.txt",
      "start": 59095915,
      "end": 59096215
    }, {
      "filename": "/Res/test/blinking_spirit.txt",
      "start": 59096215,
      "end": 59096521
    }, {
      "filename": "/Res/test/blinkmoth_nexus.txt",
      "start": 59096521,
      "end": 59097021
    }, {
      "filename": "/Res/test/bloated_toad1.txt",
      "start": 59097021,
      "end": 59097332
    }, {
      "filename": "/Res/test/bloated_toad2.txt",
      "start": 59097332,
      "end": 59097718
    }, {
      "filename": "/Res/test/bloodbond_march.txt",
      "start": 59097718,
      "end": 59098074
    }, {
      "filename": "/Res/test/bloodfire_colossus.txt",
      "start": 59098074,
      "end": 59098397
    }, {
      "filename": "/Res/test/bloodhall_ooze.txt",
      "start": 59098397,
      "end": 59098820
    }, {
      "filename": "/Res/test/bloodscale_prowler.txt",
      "start": 59098820,
      "end": 59099242
    }, {
      "filename": "/Res/test/body_double.txt",
      "start": 59099242,
      "end": 59099689
    }, {
      "filename": "/Res/test/boggart_arsonists.txt",
      "start": 59099689,
      "end": 59099974
    }, {
      "filename": "/Res/test/borderland_behemoth.txt",
      "start": 59099974,
      "end": 59100328
    }, {
      "filename": "/Res/test/bottle_gnomes.txt",
      "start": 59100328,
      "end": 59100525
    }, {
      "filename": "/Res/test/bottle_gnomes2.txt",
      "start": 59100525,
      "end": 59100878
    }, {
      "filename": "/Res/test/brainstorm.txt",
      "start": 59100878,
      "end": 59101265
    }, {
      "filename": "/Res/test/bramblewood_paragon.txt",
      "start": 59101265,
      "end": 59101600
    }, {
      "filename": "/Res/test/brass_man.txt",
      "start": 59101600,
      "end": 59101892
    }, {
      "filename": "/Res/test/brass_man_i161.txt",
      "start": 59101892,
      "end": 59102309
    }, {
      "filename": "/Res/test/briarhorn.txt",
      "start": 59102309,
      "end": 59102691
    }, {
      "filename": "/Res/test/bringer_of_the_red_dawn.txt",
      "start": 59102691,
      "end": 59103436
    }, {
      "filename": "/Res/test/bugs/ability_stacking_i175.txt",
      "start": 59103436,
      "end": 59104103
    }, {
      "filename": "/Res/test/bugs/angry_mob6_i240.txt",
      "start": 59104103,
      "end": 59104775
    }, {
      "filename": "/Res/test/bugs/blocking_modifiers_i160.txt",
      "start": 59104775,
      "end": 59105745
    }, {
      "filename": "/Res/test/bugs/drain_life_nonblack_i164.txt",
      "start": 59105745,
      "end": 59106146
    }, {
      "filename": "/Res/test/bugs/fallowsage_ailoop_i227.txt",
      "start": 59106146,
      "end": 59106486
    }, {
      "filename": "/Res/test/bugs/fallowsage_i227.txt",
      "start": 59106486,
      "end": 59106934
    }, {
      "filename": "/Res/test/bugs/miraculous_recovery_i306.txt",
      "start": 59106934,
      "end": 59107448
    }, {
      "filename": "/Res/test/buyback.txt",
      "start": 59107448,
      "end": 59107826
    }, {
      "filename": "/Res/test/cage_of_hands.txt",
      "start": 59107826,
      "end": 59108193
    }, {
      "filename": "/Res/test/castle.txt",
      "start": 59108193,
      "end": 59108753
    }, {
      "filename": "/Res/test/cathodion.txt",
      "start": 59108753,
      "end": 59109173
    }, {
      "filename": "/Res/test/celestial_mantle.txt",
      "start": 59109173,
      "end": 59109714
    }, {
      "filename": "/Res/test/celestial_purge.txt",
      "start": 59109714,
      "end": 59109961
    }, {
      "filename": "/Res/test/celestial_sword.txt",
      "start": 59109961,
      "end": 59110428
    }, {
      "filename": "/Res/test/chainbreaker.txt",
      "start": 59110428,
      "end": 59110684
    }, {
      "filename": "/Res/test/circle_of_protection.txt",
      "start": 59110684,
      "end": 59111042
    }, {
      "filename": "/Res/test/circle_of_protection_i211.txt",
      "start": 59111042,
      "end": 59111450
    }, {
      "filename": "/Res/test/civic_wayfinder.txt",
      "start": 59111450,
      "end": 59111778
    }, {
      "filename": "/Res/test/clone.txt",
      "start": 59111778,
      "end": 59112280
    }, {
      "filename": "/Res/test/clone2.txt",
      "start": 59112280,
      "end": 59112785
    }, {
      "filename": "/Res/test/clone3.txt",
      "start": 59112785,
      "end": 59113228
    }, {
      "filename": "/Res/test/clone4.txt",
      "start": 59113228,
      "end": 59113800
    }, {
      "filename": "/Res/test/cockatrice.txt",
      "start": 59113800,
      "end": 59114150
    }, {
      "filename": "/Res/test/cockatrice_i228.txt",
      "start": 59114150,
      "end": 59114585
    }, {
      "filename": "/Res/test/colossus_of_sardia1.txt",
      "start": 59114585,
      "end": 59115339
    }, {
      "filename": "/Res/test/colossus_of_sardia2.txt",
      "start": 59115339,
      "end": 59116070
    }, {
      "filename": "/Res/test/composite_golem.txt",
      "start": 59116070,
      "end": 59116370
    }, {
      "filename": "/Res/test/conservator.txt",
      "start": 59116370,
      "end": 59116726
    }, {
      "filename": "/Res/test/consign_to_dream.txt",
      "start": 59116726,
      "end": 59117240
    }, {
      "filename": "/Res/test/control_magic.txt",
      "start": 59117240,
      "end": 59117730
    }, {
      "filename": "/Res/test/control_magic2.txt",
      "start": 59117730,
      "end": 59118186
    }, {
      "filename": "/Res/test/control_magic3.txt",
      "start": 59118186,
      "end": 59118705
    }, {
      "filename": "/Res/test/control_magic4.txt",
      "start": 59118705,
      "end": 59119280
    }, {
      "filename": "/Res/test/corrupt.txt",
      "start": 59119280,
      "end": 59119540
    }, {
      "filename": "/Res/test/counsel_of_the_soratami.txt",
      "start": 59119540,
      "end": 59119817
    }, {
      "filename": "/Res/test/counter_unless_pay_x.txt",
      "start": 59119817,
      "end": 59120378
    }, {
      "filename": "/Res/test/countershroud.txt",
      "start": 59120378,
      "end": 59121005
    }, {
      "filename": "/Res/test/counterspell.txt",
      "start": 59121005,
      "end": 59121313
    }, {
      "filename": "/Res/test/counterspell2.txt",
      "start": 59121313,
      "end": 59121851
    }, {
      "filename": "/Res/test/counterspell3.txt",
      "start": 59121851,
      "end": 59122278
    }, {
      "filename": "/Res/test/counterspell4.txt",
      "start": 59122278,
      "end": 59122641
    }, {
      "filename": "/Res/test/cranial_plating.txt",
      "start": 59122641,
      "end": 59123242
    }, {
      "filename": "/Res/test/creature_bond.txt",
      "start": 59123242,
      "end": 59123779
    }, {
      "filename": "/Res/test/crimson_kobolds.txt",
      "start": 59123779,
      "end": 59124074
    }, {
      "filename": "/Res/test/crosis_s_catacombs_1.txt",
      "start": 59124074,
      "end": 59124518
    }, {
      "filename": "/Res/test/crosis_s_catacombs_2.txt",
      "start": 59124518,
      "end": 59124963
    }, {
      "filename": "/Res/test/crucible_of_worlds.txt",
      "start": 59124963,
      "end": 59125426
    }, {
      "filename": "/Res/test/crumble.txt",
      "start": 59125426,
      "end": 59125683
    }, {
      "filename": "/Res/test/crystal_rod_i172.txt",
      "start": 59125683,
      "end": 59126097
    }, {
      "filename": "/Res/test/curiosity1_i217.txt",
      "start": 59126097,
      "end": 59126552
    }, {
      "filename": "/Res/test/curiosity2_i217.txt",
      "start": 59126552,
      "end": 59128001
    }, {
      "filename": "/Res/test/cursed_land1_i188.txt",
      "start": 59128001,
      "end": 59128425
    }, {
      "filename": "/Res/test/cursed_land3_i188.txt",
      "start": 59128425,
      "end": 59128834
    }, {
      "filename": "/Res/test/cursed_land4_i188.txt",
      "start": 59128834,
      "end": 59129246
    }, {
      "filename": "/Res/test/dark_banishing.txt",
      "start": 59129246,
      "end": 59129580
    }, {
      "filename": "/Res/test/dauntless_escort.txt",
      "start": 59129580,
      "end": 59130816
    }, {
      "filename": "/Res/test/dauthi_embrace.txt",
      "start": 59130816,
      "end": 59131154
    }, {
      "filename": "/Res/test/dawn_of_the_dead.txt",
      "start": 59131154,
      "end": 59131854
    }, {
      "filename": "/Res/test/deadshot.txt",
      "start": 59131854,
      "end": 59132383
    }, {
      "filename": "/Res/test/death_grasp.txt",
      "start": 59132383,
      "end": 59132719
    }, {
      "filename": "/Res/test/death_ward.txt",
      "start": 59132719,
      "end": 59133084
    }, {
      "filename": "/Res/test/decree_of_justice.txt",
      "start": 59133084,
      "end": 59133367
    }, {
      "filename": "/Res/test/defense_of_the_heart.txt",
      "start": 59133367,
      "end": 59134076
    }, {
      "filename": "/Res/test/deja_vu.txt",
      "start": 59134076,
      "end": 59134434
    }, {
      "filename": "/Res/test/delusions_of_mediocrity.txt",
      "start": 59134434,
      "end": 59134854
    }, {
      "filename": "/Res/test/dematerialize_flashback.txt",
      "start": 59134854,
      "end": 59135270
    }, {
      "filename": "/Res/test/dingus_egg.txt",
      "start": 59135270,
      "end": 59135795
    }, {
      "filename": "/Res/test/dingus_staff_i153.txt",
      "start": 59135795,
      "end": 59136116
    }, {
      "filename": "/Res/test/divergent_growth.txt",
      "start": 59136116,
      "end": 59136437
    }, {
      "filename": "/Res/test/doomed_necromancer.txt",
      "start": 59136437,
      "end": 59136703
    }, {
      "filename": "/Res/test/double_strike2_i145.txt",
      "start": 59136703,
      "end": 59137010
    }, {
      "filename": "/Res/test/double_strike_i145.txt",
      "start": 59137010,
      "end": 59137479
    }, {
      "filename": "/Res/test/double_strike_vs_regen_i563.txt",
      "start": 59137479,
      "end": 59138155
    }, {
      "filename": "/Res/test/dragon_broodmother_i491.txt",
      "start": 59138155,
      "end": 59138523
    }, {
      "filename": "/Res/test/dragon_fodder.txt",
      "start": 59138523,
      "end": 59138817
    }, {
      "filename": "/Res/test/dragon_fodder2.txt",
      "start": 59138817,
      "end": 59139308
    }, {
      "filename": "/Res/test/dragon_whelp_i154.txt",
      "start": 59139308,
      "end": 59140091
    }, {
      "filename": "/Res/test/drain_life.txt",
      "start": 59140091,
      "end": 59140373
    }, {
      "filename": "/Res/test/dream_fracture_i142.txt",
      "start": 59140373,
      "end": 59141112
    }, {
      "filename": "/Res/test/dregscape_zombie_unearth.txt",
      "start": 59141112,
      "end": 59141576
    }, {
      "filename": "/Res/test/drift_of_the_dead.txt",
      "start": 59141576,
      "end": 59142043
    }, {
      "filename": "/Res/test/dromad_purebred.txt",
      "start": 59142043,
      "end": 59142353
    }, {
      "filename": "/Res/test/dross_golem.txt",
      "start": 59142353,
      "end": 59142715
    }, {
      "filename": "/Res/test/dross_harvester.txt",
      "start": 59142715,
      "end": 59143162
    }, {
      "filename": "/Res/test/duskwalker.txt",
      "start": 59143162,
      "end": 59143651
    }, {
      "filename": "/Res/test/dust_corona.txt",
      "start": 59143651,
      "end": 59144070
    }, {
      "filename": "/Res/test/dwarven_warriors.txt",
      "start": 59144070,
      "end": 59144490
    }, {
      "filename": "/Res/test/ebony_horse.txt",
      "start": 59144490,
      "end": 59145005
    }, {
      "filename": "/Res/test/ekundu_cyclops1_i218.txt",
      "start": 59145005,
      "end": 59145385
    }, {
      "filename": "/Res/test/ekundu_cyclops2_i218.txt",
      "start": 59145385,
      "end": 59145756
    }, {
      "filename": "/Res/test/elvish_piper.txt",
      "start": 59145756,
      "end": 59146050
    }, {
      "filename": "/Res/test/elvish_promenade.txt",
      "start": 59146050,
      "end": 59146446
    }, {
      "filename": "/Res/test/emblem_of_the_warmind.txt",
      "start": 59146446,
      "end": 59146865
    }, {
      "filename": "/Res/test/enchanted evening.txt",
      "start": 59146865,
      "end": 59147243
    }, {
      "filename": "/Res/test/enchantress_s_presence.txt",
      "start": 59147243,
      "end": 59147609
    }, {
      "filename": "/Res/test/endrek_sahr.txt",
      "start": 59147609,
      "end": 59148130
    }, {
      "filename": "/Res/test/enervate.txt",
      "start": 59148130,
      "end": 59148776
    }, {
      "filename": "/Res/test/erg_raiders_i157.txt",
      "start": 59148776,
      "end": 59149580
    }, {
      "filename": "/Res/test/evil_presence.txt",
      "start": 59149580,
      "end": 59149925
    }, {
      "filename": "/Res/test/evil_presence2.txt",
      "start": 59149925,
      "end": 59150339
    }, {
      "filename": "/Res/test/evil_presence3.txt",
      "start": 59150339,
      "end": 59150593
    }, {
      "filename": "/Res/test/evil_presence_i647.txt",
      "start": 59150593,
      "end": 59150974
    }, {
      "filename": "/Res/test/evil_presence_i647_2.txt",
      "start": 59150974,
      "end": 59151616
    }, {
      "filename": "/Res/test/exaltedsourcekilled.txt",
      "start": 59151616,
      "end": 59152187
    }, {
      "filename": "/Res/test/executioners_swing.txt",
      "start": 59152187,
      "end": 59152756
    }, {
      "filename": "/Res/test/executioners_swing2.txt",
      "start": 59152756,
      "end": 59153288
    }, {
      "filename": "/Res/test/executioners_swing3.txt",
      "start": 59153288,
      "end": 59153736
    }, {
      "filename": "/Res/test/explore.txt",
      "start": 59153736,
      "end": 59154025
    }, {
      "filename": "/Res/test/exquisite_blood_i953.txt",
      "start": 59154025,
      "end": 59154562
    }, {
      "filename": "/Res/test/fading.txt",
      "start": 59154562,
      "end": 59154901
    }, {
      "filename": "/Res/test/fangren_pathcutter.txt",
      "start": 59154901,
      "end": 59155403
    }, {
      "filename": "/Res/test/farhaven_elf.txt",
      "start": 59155403,
      "end": 59155719
    }, {
      "filename": "/Res/test/farmstead.txt",
      "start": 59155719,
      "end": 59156510
    }, {
      "filename": "/Res/test/fastbond.txt",
      "start": 59156510,
      "end": 59156710
    }, {
      "filename": "/Res/test/fastbond2.txt",
      "start": 59156710,
      "end": 59157001
    }, {
      "filename": "/Res/test/fatal_frenzy.txt",
      "start": 59157001,
      "end": 59157434
    }, {
      "filename": "/Res/test/fault_line.txt",
      "start": 59157434,
      "end": 59157756
    }, {
      "filename": "/Res/test/feral_hydra.txt",
      "start": 59157756,
      "end": 59157993
    }, {
      "filename": "/Res/test/fieldmist_borderpost.txt",
      "start": 59157993,
      "end": 59158306
    }, {
      "filename": "/Res/test/fire_tempest.txt",
      "start": 59158306,
      "end": 59158515
    }, {
      "filename": "/Res/test/fireball_i583.txt",
      "start": 59158515,
      "end": 59159224
    }, {
      "filename": "/Res/test/firebreathing.txt",
      "start": 59159224,
      "end": 59159573
    }, {
      "filename": "/Res/test/fists_of_ironwood.txt",
      "start": 59159573,
      "end": 59160010
    }, {
      "filename": "/Res/test/fizzleto_exile.txt",
      "start": 59160010,
      "end": 59160368
    }, {
      "filename": "/Res/test/fizzleto_hand.txt",
      "start": 59160368,
      "end": 59160737
    }, {
      "filename": "/Res/test/fizzleto_librarytop.txt",
      "start": 59160737,
      "end": 59161103
    }, {
      "filename": "/Res/test/flagstones.txt",
      "start": 59161103,
      "end": 59161458
    }, {
      "filename": "/Res/test/flame_fusillade_i265.txt",
      "start": 59161458,
      "end": 59161780
    }, {
      "filename": "/Res/test/flare.txt",
      "start": 59161780,
      "end": 59162169
    }, {
      "filename": "/Res/test/fledgling_imp.txt",
      "start": 59162169,
      "end": 59162544
    }, {
      "filename": "/Res/test/fledgling_imp2.txt",
      "start": 59162544,
      "end": 59163072
    }, {
      "filename": "/Res/test/fleshformer.txt",
      "start": 59163072,
      "end": 59163483
    }, {
      "filename": "/Res/test/flowstone_hellion.txt",
      "start": 59163483,
      "end": 59163935
    }, {
      "filename": "/Res/test/flowstone_slide.txt",
      "start": 59163935,
      "end": 59164328
    }, {
      "filename": "/Res/test/fog.txt",
      "start": 59164328,
      "end": 59164769
    }, {
      "filename": "/Res/test/fog_bank.txt",
      "start": 59164769,
      "end": 59165079
    }, {
      "filename": "/Res/test/fog_effect_i286.txt",
      "start": 59165079,
      "end": 59165537
    }, {
      "filename": "/Res/test/foratog.txt",
      "start": 59165537,
      "end": 59165895
    }, {
      "filename": "/Res/test/force_of_nature.txt",
      "start": 59165895,
      "end": 59166184
    }, {
      "filename": "/Res/test/force_of_nature2.txt",
      "start": 59166184,
      "end": 59166466
    }, {
      "filename": "/Res/test/force_of_nature3.txt",
      "start": 59166466,
      "end": 59166731
    }, {
      "filename": "/Res/test/force_of_will.txt",
      "start": 59166731,
      "end": 59167135
    }, {
      "filename": "/Res/test/formidable.txt",
      "start": 59167135,
      "end": 59167846
    }, {
      "filename": "/Res/test/fountain_of_youth.txt",
      "start": 59167846,
      "end": 59168098
    }, {
      "filename": "/Res/test/fungus_sliver.txt",
      "start": 59168098,
      "end": 59168503
    }, {
      "filename": "/Res/test/fury_charm.txt",
      "start": 59168503,
      "end": 59168871
    }, {
      "filename": "/Res/test/gamble.txt",
      "start": 59168871,
      "end": 59169544
    }, {
      "filename": "/Res/test/gelatinous_genesis.txt",
      "start": 59169544,
      "end": 59169955
    }, {
      "filename": "/Res/test/gempalm_avenger.txt",
      "start": 59169955,
      "end": 59170548
    }, {
      "filename": "/Res/test/generic/attacks_each_turn.txt",
      "start": 59170548,
      "end": 59170841
    }, {
      "filename": "/Res/test/generic/becomes_transform_i559.txt",
      "start": 59170841,
      "end": 59171481
    }, {
      "filename": "/Res/test/generic/becomes_transform_i559_2.txt",
      "start": 59171481,
      "end": 59172329
    }, {
      "filename": "/Res/test/generic/bushido_1.txt",
      "start": 59172329,
      "end": 59172796
    }, {
      "filename": "/Res/test/generic/bushido_2.txt",
      "start": 59172796,
      "end": 59173254
    }, {
      "filename": "/Res/test/generic/changeling_i501.txt",
      "start": 59173254,
      "end": 59173665
    }, {
      "filename": "/Res/test/generic/cycling.txt",
      "start": 59173665,
      "end": 59173896
    }, {
      "filename": "/Res/test/generic/cycling2.txt",
      "start": 59173896,
      "end": 59174407
    }, {
      "filename": "/Res/test/generic/deathtouch.txt",
      "start": 59174407,
      "end": 59174726
    }, {
      "filename": "/Res/test/generic/devotion.txt",
      "start": 59174726,
      "end": 59175532
    }, {
      "filename": "/Res/test/generic/doesnotuntap.txt",
      "start": 59175532,
      "end": 59176074
    }, {
      "filename": "/Res/test/generic/doesnotuntap2.txt",
      "start": 59176074,
      "end": 59176541
    }, {
      "filename": "/Res/test/generic/double_strike.txt",
      "start": 59176541,
      "end": 59176740
    }, {
      "filename": "/Res/test/generic/equip_landfall_buff.txt",
      "start": 59176740,
      "end": 59177286
    }, {
      "filename": "/Res/test/generic/equip_reach.txt",
      "start": 59177286,
      "end": 59177755
    }, {
      "filename": "/Res/test/generic/equip_shroud.txt",
      "start": 59177755,
      "end": 59178295
    }, {
      "filename": "/Res/test/generic/equip_shroud2.txt",
      "start": 59178295,
      "end": 59178911
    }, {
      "filename": "/Res/test/generic/equip_wither.txt",
      "start": 59178911,
      "end": 59179790
    }, {
      "filename": "/Res/test/generic/equipment_i252.txt",
      "start": 59179790,
      "end": 59180352
    }, {
      "filename": "/Res/test/generic/evolve.txt",
      "start": 59180352,
      "end": 59180825
    }, {
      "filename": "/Res/test/generic/exalted.txt",
      "start": 59180825,
      "end": 59181242
    }, {
      "filename": "/Res/test/generic/exalted_i143.txt",
      "start": 59181242,
      "end": 59181929
    }, {
      "filename": "/Res/test/generic/exalted_i310.txt",
      "start": 59181929,
      "end": 59182296
    }, {
      "filename": "/Res/test/generic/extra_turn.txt",
      "start": 59182296,
      "end": 59182865
    }, {
      "filename": "/Res/test/generic/fear.txt",
      "start": 59182865,
      "end": 59183214
    }, {
      "filename": "/Res/test/generic/fear_i147.txt",
      "start": 59183214,
      "end": 59183969
    }, {
      "filename": "/Res/test/generic/first_and_double_strike1_i187.txt",
      "start": 59183969,
      "end": 59184497
    }, {
      "filename": "/Res/test/generic/first_and_double_strike2_i187.txt",
      "start": 59184497,
      "end": 59184993
    }, {
      "filename": "/Res/test/generic/first_strike.txt",
      "start": 59184993,
      "end": 59185241
    }, {
      "filename": "/Res/test/generic/first_strike2.txt",
      "start": 59185241,
      "end": 59185645
    }, {
      "filename": "/Res/test/generic/first_strike3.txt",
      "start": 59185645,
      "end": 59185949
    }, {
      "filename": "/Res/test/generic/flanking.txt",
      "start": 59185949,
      "end": 59186413
    }, {
      "filename": "/Res/test/generic/fresh.txt",
      "start": 59186413,
      "end": 59187019
    }, {
      "filename": "/Res/test/generic/hybrid_mana.txt",
      "start": 59187019,
      "end": 59187224
    }, {
      "filename": "/Res/test/generic/hybrid_mana_2.txt",
      "start": 59187224,
      "end": 59187630
    }, {
      "filename": "/Res/test/generic/hybrid_mana_3.txt",
      "start": 59187630,
      "end": 59188045
    }, {
      "filename": "/Res/test/generic/indestructible.txt",
      "start": 59188045,
      "end": 59188372
    }, {
      "filename": "/Res/test/generic/indestructible_2_i570.txt",
      "start": 59188372,
      "end": 59188778
    }, {
      "filename": "/Res/test/generic/kicker.txt",
      "start": 59188778,
      "end": 59189426
    }, {
      "filename": "/Res/test/generic/kicker2.txt",
      "start": 59189426,
      "end": 59190080
    }, {
      "filename": "/Res/test/generic/lands_max_per_turn.txt",
      "start": 59190080,
      "end": 59190292
    }, {
      "filename": "/Res/test/generic/landwalk.txt",
      "start": 59190292,
      "end": 59190668
    }, {
      "filename": "/Res/test/generic/legendary.txt",
      "start": 59190668,
      "end": 59191e3
    }, {
      "filename": "/Res/test/generic/level_up.txt",
      "start": 59191e3,
      "end": 59191502
    }, {
      "filename": "/Res/test/generic/level_up2.txt",
      "start": 59191502,
      "end": 59191969
    }, {
      "filename": "/Res/test/generic/lifelink.txt",
      "start": 59191969,
      "end": 59192184
    }, {
      "filename": "/Res/test/generic/lord_counter.txt",
      "start": 59192184,
      "end": 59192541
    }, {
      "filename": "/Res/test/generic/lord_counter_any.txt",
      "start": 59192541,
      "end": 59192869
    }, {
      "filename": "/Res/test/generic/m10_blockers.txt",
      "start": 59192869,
      "end": 59193302
    }, {
      "filename": "/Res/test/generic/m10_blockers2.txt",
      "start": 59193302,
      "end": 59193806
    }, {
      "filename": "/Res/test/generic/must1.txt",
      "start": 59193806,
      "end": 59194068
    }, {
      "filename": "/Res/test/generic/must2.txt",
      "start": 59194068,
      "end": 59194307
    }, {
      "filename": "/Res/test/generic/nofizzle.txt",
      "start": 59194307,
      "end": 59194802
    }, {
      "filename": "/Res/test/generic/oneblocker.txt",
      "start": 59194802,
      "end": 59195144
    }, {
      "filename": "/Res/test/generic/persist.txt",
      "start": 59195144,
      "end": 59195549
    }, {
      "filename": "/Res/test/generic/persist2.txt",
      "start": 59195549,
      "end": 59196398
    }, {
      "filename": "/Res/test/generic/persist3.txt",
      "start": 59196398,
      "end": 59196956
    }, {
      "filename": "/Res/test/generic/phases.txt",
      "start": 59196956,
      "end": 59197143
    }, {
      "filename": "/Res/test/generic/preventalldamage.txt",
      "start": 59197143,
      "end": 59197743
    }, {
      "filename": "/Res/test/generic/rampage.txt",
      "start": 59197743,
      "end": 59198010
    }, {
      "filename": "/Res/test/generic/rampage2.txt",
      "start": 59198010,
      "end": 59198649
    }, {
      "filename": "/Res/test/generic/rampage3.txt",
      "start": 59198649,
      "end": 59199179
    }, {
      "filename": "/Res/test/generic/rampage_vs_first_strike.txt",
      "start": 59199179,
      "end": 59199628
    }, {
      "filename": "/Res/test/generic/regenerate.txt",
      "start": 59199628,
      "end": 59199945
    }, {
      "filename": "/Res/test/generic/regenerate_wither_i146.txt",
      "start": 59199945,
      "end": 59200762
    }, {
      "filename": "/Res/test/generic/sacrifice.txt",
      "start": 59200762,
      "end": 59201241
    }, {
      "filename": "/Res/test/generic/skip_turn.txt",
      "start": 59201241,
      "end": 59202033
    }, {
      "filename": "/Res/test/generic/summoning_sickness.txt",
      "start": 59202033,
      "end": 59202319
    }, {
      "filename": "/Res/test/generic/sunburst.txt",
      "start": 59202319,
      "end": 59202798
    }, {
      "filename": "/Res/test/generic/tap_other_card_as_cost.txt",
      "start": 59202798,
      "end": 59203279
    }, {
      "filename": "/Res/test/generic/targetController_damage.txt",
      "start": 59203279,
      "end": 59203689
    }, {
      "filename": "/Res/test/generic/targetController_life.txt",
      "start": 59203689,
      "end": 59204129
    }, {
      "filename": "/Res/test/generic/targetController_life2.txt",
      "start": 59204129,
      "end": 59204587
    }, {
      "filename": "/Res/test/generic/thisforeach.txt",
      "start": 59204587,
      "end": 59204999
    }, {
      "filename": "/Res/test/generic/tokens.txt",
      "start": 59204999,
      "end": 59205396
    }, {
      "filename": "/Res/test/generic/tokens2.txt",
      "start": 59205396,
      "end": 59205801
    }, {
      "filename": "/Res/test/generic/trample.txt",
      "start": 59205801,
      "end": 59206198
    }, {
      "filename": "/Res/test/generic/trample_vs_indestructible.txt",
      "start": 59206198,
      "end": 59206734
    }, {
      "filename": "/Res/test/generic/trample_vs_multiblock.txt",
      "start": 59206734,
      "end": 59207167
    }, {
      "filename": "/Res/test/generic/trigger_attacking.txt",
      "start": 59207167,
      "end": 59207543
    }, {
      "filename": "/Res/test/generic/trigger_blocked.txt",
      "start": 59207543,
      "end": 59207950
    }, {
      "filename": "/Res/test/generic/trigger_blocking.txt",
      "start": 59207950,
      "end": 59208354
    }, {
      "filename": "/Res/test/generic/trigger_combatdamaged_1.txt",
      "start": 59208354,
      "end": 59208865
    }, {
      "filename": "/Res/test/generic/trigger_combatdamaged_2.txt",
      "start": 59208865,
      "end": 59209380
    }, {
      "filename": "/Res/test/generic/trigger_drawn.txt",
      "start": 59209380,
      "end": 59209816
    }, {
      "filename": "/Res/test/generic/trigger_noncombatdamaged.txt",
      "start": 59209816,
      "end": 59210213
    }, {
      "filename": "/Res/test/generic/trigger_untapped.txt",
      "start": 59210213,
      "end": 59210769
    }, {
      "filename": "/Res/test/generic/triggers_at_movedto_i179.txt",
      "start": 59210769,
      "end": 59211709
    }, {
      "filename": "/Res/test/generic/wither.txt",
      "start": 59211709,
      "end": 59212186
    }, {
      "filename": "/Res/test/ghost_warden.txt",
      "start": 59212186,
      "end": 59212478
    }, {
      "filename": "/Res/test/giant_growth.txt",
      "start": 59212478,
      "end": 59212790
    }, {
      "filename": "/Res/test/giant_growth2.txt",
      "start": 59212790,
      "end": 59213108
    }, {
      "filename": "/Res/test/glen_elendra_archmage_i222.txt",
      "start": 59213108,
      "end": 59213624
    }, {
      "filename": "/Res/test/glimpse_the_unthinkable.txt",
      "start": 59213624,
      "end": 59214108
    }, {
      "filename": "/Res/test/gnarled_effigy.txt",
      "start": 59214108,
      "end": 59214561
    }, {
      "filename": "/Res/test/gnat_alley_creeper1.txt",
      "start": 59214561,
      "end": 59214927
    }, {
      "filename": "/Res/test/gnat_alley_creeper2.txt",
      "start": 59214927,
      "end": 59215338
    }, {
      "filename": "/Res/test/goblin_balloon_brigade.txt",
      "start": 59215338,
      "end": 59215620
    }, {
      "filename": "/Res/test/goblin_balloon_brigade2.txt",
      "start": 59215620,
      "end": 59216044
    }, {
      "filename": "/Res/test/goblin_gardener.txt",
      "start": 59216044,
      "end": 59216326
    }, {
      "filename": "/Res/test/goblin_king.txt",
      "start": 59216326,
      "end": 59216635
    }, {
      "filename": "/Res/test/goblin_lackey1.txt",
      "start": 59216635,
      "end": 59217025
    }, {
      "filename": "/Res/test/goblin_lackey2.txt",
      "start": 59217025,
      "end": 59217401
    }, {
      "filename": "/Res/test/goblin_lackey3.txt",
      "start": 59217401,
      "end": 59217771
    }, {
      "filename": "/Res/test/goblin_lackey4.txt",
      "start": 59217771,
      "end": 59218188
    }, {
      "filename": "/Res/test/goblin_offensive.txt",
      "start": 59218188,
      "end": 59218424
    }, {
      "filename": "/Res/test/goblin_razerunners.txt",
      "start": 59218424,
      "end": 59218744
    }, {
      "filename": "/Res/test/golgari_germination_i153.txt",
      "start": 59218744,
      "end": 59219103
    }, {
      "filename": "/Res/test/gravedigger.txt",
      "start": 59219103,
      "end": 59219426
    }, {
      "filename": "/Res/test/gravity_well.txt",
      "start": 59219426,
      "end": 59219844
    }, {
      "filename": "/Res/test/gravity_well2.txt",
      "start": 59219844,
      "end": 59220274
    }, {
      "filename": "/Res/test/great_defender.txt",
      "start": 59220274,
      "end": 59220699
    }, {
      "filename": "/Res/test/griselbrand.txt",
      "start": 59220699,
      "end": 59221392
    }, {
      "filename": "/Res/test/guild_keyword.txt",
      "start": 59221392,
      "end": 59222379
    }, {
      "filename": "/Res/test/hannas_custody.txt",
      "start": 59222379,
      "end": 59222843
    }, {
      "filename": "/Res/test/harpoon_sniper.txt",
      "start": 59222843,
      "end": 59223274
    }, {
      "filename": "/Res/test/haunting_echoes.txt",
      "start": 59223274,
      "end": 59223986
    }, {
      "filename": "/Res/test/hellfire.txt",
      "start": 59223986,
      "end": 59224302
    }, {
      "filename": "/Res/test/helm_of_kaldra1.txt",
      "start": 59224302,
      "end": 59224821
    }, {
      "filename": "/Res/test/high_tide.txt",
      "start": 59224821,
      "end": 59225272
    }, {
      "filename": "/Res/test/hollowhenge scavenger2_MORBID.txt",
      "start": 59225272,
      "end": 59225725
    }, {
      "filename": "/Res/test/hollowhenge scavenger_MORBID.txt",
      "start": 59225725,
      "end": 59226260
    }, {
      "filename": "/Res/test/holy_day_i226.txt",
      "start": 59226260,
      "end": 59226717
    }, {
      "filename": "/Res/test/hopping_automaton_i232.txt",
      "start": 59226717,
      "end": 59227205
    }, {
      "filename": "/Res/test/horned_helm.txt",
      "start": 59227205,
      "end": 59227615
    }, {
      "filename": "/Res/test/howl_from_beyond.txt",
      "start": 59227615,
      "end": 59227995
    }, {
      "filename": "/Res/test/howl_of_the_night_pack.txt",
      "start": 59227995,
      "end": 59228245
    }, {
      "filename": "/Res/test/howling_mine_i614.txt",
      "start": 59228245,
      "end": 59228527
    }, {
      "filename": "/Res/test/hunted_dragon.txt",
      "start": 59228527,
      "end": 59228926
    }, {
      "filename": "/Res/test/hunting_grounds.txt",
      "start": 59228926,
      "end": 59229682
    }, {
      "filename": "/Res/test/hunting_pack.txt",
      "start": 59229682,
      "end": 59230049
    }, {
      "filename": "/Res/test/hurricane.txt",
      "start": 59230049,
      "end": 59230369
    }, {
      "filename": "/Res/test/hyalopterous_lemure.txt",
      "start": 59230369,
      "end": 59230785
    }, {
      "filename": "/Res/test/hymn_of_rebirth.txt",
      "start": 59230785,
      "end": 59231063
    }, {
      "filename": "/Res/test/hypnotic_specter.txt",
      "start": 59231063,
      "end": 59231420
    }, {
      "filename": "/Res/test/icatian_priest.txt",
      "start": 59231420,
      "end": 59231920
    }, {
      "filename": "/Res/test/imaginary_pet.txt",
      "start": 59231920,
      "end": 59232125
    }, {
      "filename": "/Res/test/immaculate_magistrate.txt",
      "start": 59232125,
      "end": 59232551
    }, {
      "filename": "/Res/test/impending_disaster.txt",
      "start": 59232551,
      "end": 59233086
    }, {
      "filename": "/Res/test/incinerate.txt",
      "start": 59233086,
      "end": 59233471
    }, {
      "filename": "/Res/test/instill_energy_i166.txt",
      "start": 59233471,
      "end": 59234211
    }, {
      "filename": "/Res/test/invigorate#2.txt",
      "start": 59234211,
      "end": 59234798
    }, {
      "filename": "/Res/test/invigorate.txt",
      "start": 59234798,
      "end": 59235458
    }, {
      "filename": "/Res/test/iron_will_i270.txt",
      "start": 59235458,
      "end": 59236038
    }, {
      "filename": "/Res/test/ironclaw_orcs.txt",
      "start": 59236038,
      "end": 59236544
    }, {
      "filename": "/Res/test/ivy_elemental.txt",
      "start": 59236544,
      "end": 59236976
    }, {
      "filename": "/Res/test/jodahs_avenger.txt",
      "start": 59236976,
      "end": 59237750
    }, {
      "filename": "/Res/test/juggernaut.txt",
      "start": 59237750,
      "end": 59238080
    }, {
      "filename": "/Res/test/jump.txt",
      "start": 59238080,
      "end": 59238399
    }, {
      "filename": "/Res/test/juniper_order_ranger.txt",
      "start": 59238399,
      "end": 59238694
    }, {
      "filename": "/Res/test/kaldra.txt",
      "start": 59238694,
      "end": 59239149
    }, {
      "filename": "/Res/test/karns_touch_i233.txt",
      "start": 59239149,
      "end": 59239662
    }, {
      "filename": "/Res/test/keldon_warlord.txt",
      "start": 59239662,
      "end": 59240340
    }, {
      "filename": "/Res/test/keldon_warlord2.txt",
      "start": 59240340,
      "end": 59240614
    }, {
      "filename": "/Res/test/khalni_hydra.txt",
      "start": 59240614,
      "end": 59241071
    }, {
      "filename": "/Res/test/kird_ape.txt",
      "start": 59241071,
      "end": 59241684
    }, {
      "filename": "/Res/test/kjeldoran_frostbeast1.txt",
      "start": 59241684,
      "end": 59242087
    }, {
      "filename": "/Res/test/kjeldoran_frostbeast2_i167.txt",
      "start": 59242087,
      "end": 59242781
    }, {
      "filename": "/Res/test/knight_captain_of_eos_i294.txt",
      "start": 59242781,
      "end": 59243261
    }, {
      "filename": "/Res/test/knight_captain_of_eos_i294_2.txt",
      "start": 59243261,
      "end": 59243783
    }, {
      "filename": "/Res/test/knight_of_new_alara.txt",
      "start": 59243783,
      "end": 59244320
    }, {
      "filename": "/Res/test/kormus_bell_i301.txt",
      "start": 59244320,
      "end": 59244826
    }, {
      "filename": "/Res/test/kraken_eye.txt",
      "start": 59244826,
      "end": 59245083
    }, {
      "filename": "/Res/test/kraken_eye2.txt",
      "start": 59245083,
      "end": 59245501
    }, {
      "filename": "/Res/test/kraken_eye3.txt",
      "start": 59245501,
      "end": 59245793
    }, {
      "filename": "/Res/test/kraken_eye4.txt",
      "start": 59245793,
      "end": 59246265
    }, {
      "filename": "/Res/test/krosan_beast.txt",
      "start": 59246265,
      "end": 59246649
    }, {
      "filename": "/Res/test/krosan_beast2.txt",
      "start": 59246649,
      "end": 59246949
    }, {
      "filename": "/Res/test/kudzu.txt",
      "start": 59246949,
      "end": 59247292
    }, {
      "filename": "/Res/test/kudzu2.txt",
      "start": 59247292,
      "end": 59247656
    }, {
      "filename": "/Res/test/kudzu_i168.txt",
      "start": 59247656,
      "end": 59248215
    }, {
      "filename": "/Res/test/leveler.txt",
      "start": 59248215,
      "end": 59248464
    }, {
      "filename": "/Res/test/leyline_of_the_void.txt",
      "start": 59248464,
      "end": 59249056
    }, {
      "filename": "/Res/test/lhurgoyf.txt",
      "start": 59249056,
      "end": 59249535
    }, {
      "filename": "/Res/test/liability.txt",
      "start": 59249535,
      "end": 59249854
    }, {
      "filename": "/Res/test/library_of_alexandria1.txt",
      "start": 59249854,
      "end": 59250376
    }, {
      "filename": "/Res/test/library_of_alexandria2.txt",
      "start": 59250376,
      "end": 59251172
    }, {
      "filename": "/Res/test/library_of_alexandria3.txt",
      "start": 59251172,
      "end": 59252e3
    }, {
      "filename": "/Res/test/lifeforce.txt",
      "start": 59252e3,
      "end": 59252304
    }, {
      "filename": "/Res/test/lifeline.txt",
      "start": 59252304,
      "end": 59252825
    }, {
      "filename": "/Res/test/lifetap.txt",
      "start": 59252825,
      "end": 59253037
    }, {
      "filename": "/Res/test/lifetap2.txt",
      "start": 59253037,
      "end": 59253426
    }, {
      "filename": "/Res/test/lightmine_field.txt",
      "start": 59253426,
      "end": 59253740
    }, {
      "filename": "/Res/test/lightmine_field2.txt",
      "start": 59253740,
      "end": 59254059
    }, {
      "filename": "/Res/test/living_artifact_i169.txt",
      "start": 59254059,
      "end": 59254459
    }, {
      "filename": "/Res/test/living_lands.txt",
      "start": 59254459,
      "end": 59254674
    }, {
      "filename": "/Res/test/livingweapon.txt",
      "start": 59254674,
      "end": 59255065
    }, {
      "filename": "/Res/test/lord_of_the_pit.txt",
      "start": 59255065,
      "end": 59255290
    }, {
      "filename": "/Res/test/lord_of_the_pit2.txt",
      "start": 59255290,
      "end": 59255573
    }, {
      "filename": "/Res/test/magma_spray.txt",
      "start": 59255573,
      "end": 59255944
    }, {
      "filename": "/Res/test/manabarbs_dual_lands_i562.txt",
      "start": 59255944,
      "end": 59256247
    }, {
      "filename": "/Res/test/manual/README.txt",
      "start": 59256247,
      "end": 59256453
    }, {
      "filename": "/Res/test/manual/ai_clone_i209.txt",
      "start": 59256453,
      "end": 59256617
    }, {
      "filename": "/Res/test/manual/ai_fear.txt",
      "start": 59256617,
      "end": 59256831
    }, {
      "filename": "/Res/test/manual/attackers.txt",
      "start": 59256831,
      "end": 59256973
    }, {
      "filename": "/Res/test/manual/control.txt",
      "start": 59256973,
      "end": 59257168
    }, {
      "filename": "/Res/test/manual/control_change_untap_i192.txt",
      "start": 59257168,
      "end": 59258056
    }, {
      "filename": "/Res/test/manual/deathtouch_assign.txt",
      "start": 59258056,
      "end": 59258395
    }, {
      "filename": "/Res/test/manual/fetchland_shuffle_i170.txt",
      "start": 59258395,
      "end": 59258608
    }, {
      "filename": "/Res/test/manual/first_strike.txt",
      "start": 59258608,
      "end": 59258748
    }, {
      "filename": "/Res/test/manual/first_strike2.txt",
      "start": 59258748,
      "end": 59259061
    }, {
      "filename": "/Res/test/manual/howl_from_beyond_ai.txt",
      "start": 59259061,
      "end": 59259442
    }, {
      "filename": "/Res/test/manual/kicker_crash_i149.txt",
      "start": 59259442,
      "end": 59259731
    }, {
      "filename": "/Res/test/manual/knight_reliquary.txt",
      "start": 59259731,
      "end": 59260008
    }, {
      "filename": "/Res/test/manual/legendary_ai.txt",
      "start": 59260008,
      "end": 59260282
    }, {
      "filename": "/Res/test/manual/library.txt",
      "start": 59260282,
      "end": 59260674
    }, {
      "filename": "/Res/test/manual/limitor_i140.txt",
      "start": 59260674,
      "end": 59261085
    }, {
      "filename": "/Res/test/manual/m10_blockers.txt",
      "start": 59261085,
      "end": 59261421
    }, {
      "filename": "/Res/test/manual/order_blockers.txt",
      "start": 59261421,
      "end": 59261862
    }, {
      "filename": "/Res/test/manual/p2_attacks.txt",
      "start": 59261862,
      "end": 59262216
    }, {
      "filename": "/Res/test/manual/serpent_assassin_ai.txt",
      "start": 59262216,
      "end": 59262582
    }, {
      "filename": "/Res/test/manual/slide_i251.txt",
      "start": 59262582,
      "end": 59262961
    }, {
      "filename": "/Res/test/manual/tokens.txt",
      "start": 59262961,
      "end": 59263291
    }, {
      "filename": "/Res/test/manual/torture_ai.txt",
      "start": 59263291,
      "end": 59263618
    }, {
      "filename": "/Res/test/master_decoy.txt",
      "start": 59263618,
      "end": 59264352
    }, {
      "filename": "/Res/test/master_of_etherium.txt",
      "start": 59264352,
      "end": 59264675
    }, {
      "filename": "/Res/test/masticore.txt",
      "start": 59264675,
      "end": 59264913
    }, {
      "filename": "/Res/test/masticore2.txt",
      "start": 59264913,
      "end": 59265134
    }, {
      "filename": "/Res/test/maze_of_ith.txt",
      "start": 59265134,
      "end": 59265759
    }, {
      "filename": "/Res/test/meekstone.txt",
      "start": 59265759,
      "end": 59266320
    }, {
      "filename": "/Res/test/meliras_keepers.txt",
      "start": 59266320,
      "end": 59266851
    }, {
      "filename": "/Res/test/memnarch.txt",
      "start": 59266851,
      "end": 59267274
    }, {
      "filename": "/Res/test/memory_erosion.txt",
      "start": 59267274,
      "end": 59267527
    }, {
      "filename": "/Res/test/mephidross_vampire.txt",
      "start": 59267527,
      "end": 59268014
    }, {
      "filename": "/Res/test/merfolk_looter.txt",
      "start": 59268014,
      "end": 59268365
    }, {
      "filename": "/Res/test/merrow_reejerey.txt",
      "start": 59268365,
      "end": 59268849
    }, {
      "filename": "/Res/test/millstone.txt",
      "start": 59268849,
      "end": 59269279
    }, {
      "filename": "/Res/test/miraculous_recovery.txt",
      "start": 59269279,
      "end": 59269926
    }, {
      "filename": "/Res/test/mirri_the_cursed.txt",
      "start": 59269926,
      "end": 59270451
    }, {
      "filename": "/Res/test/mirri_the_cursed2_i284.txt",
      "start": 59270451,
      "end": 59270891
    }, {
      "filename": "/Res/test/misc01.txt",
      "start": 59270891,
      "end": 59271919
    }, {
      "filename": "/Res/test/misty_rainforest_i604.txt",
      "start": 59271919,
      "end": 59272292
    }, {
      "filename": "/Res/test/moat.txt",
      "start": 59272292,
      "end": 59272663
    }, {
      "filename": "/Res/test/mobile_fort.txt",
      "start": 59272663,
      "end": 59272966
    }, {
      "filename": "/Res/test/mogg_flunkies1_i193.txt",
      "start": 59272966,
      "end": 59273473
    }, {
      "filename": "/Res/test/momir/keldon_warlord.txt",
      "start": 59273473,
      "end": 59273811
    }, {
      "filename": "/Res/test/momir/overcost.txt",
      "start": 59273811,
      "end": 59274043
    }, {
      "filename": "/Res/test/momir/persist_i304.txt",
      "start": 59274043,
      "end": 59274507
    }, {
      "filename": "/Res/test/mortuary.txt",
      "start": 59274507,
      "end": 59274765
    }, {
      "filename": "/Res/test/nantuko_husk.txt",
      "start": 59274765,
      "end": 59275105
    }, {
      "filename": "/Res/test/natural_order.txt",
      "start": 59275105,
      "end": 59275706
    }, {
      "filename": "/Res/test/necrogenesis.txt",
      "start": 59275706,
      "end": 59276079
    }, {
      "filename": "/Res/test/nightmare.txt",
      "start": 59276079,
      "end": 59276303
    }, {
      "filename": "/Res/test/northern_paladin.txt",
      "start": 59276303,
      "end": 59276599
    }, {
      "filename": "/Res/test/northern_paladin2.txt",
      "start": 59276599,
      "end": 59276891
    }, {
      "filename": "/Res/test/ondu_cleric.txt",
      "start": 59276891,
      "end": 59277220
    }, {
      "filename": "/Res/test/orcish_artillery.txt",
      "start": 59277220,
      "end": 59277557
    }, {
      "filename": "/Res/test/orcish_lumberjack.txt",
      "start": 59277557,
      "end": 59277855
    }, {
      "filename": "/Res/test/orims_chant2.txt",
      "start": 59277855,
      "end": 59278603
    }, {
      "filename": "/Res/test/orims_chant_i595.txt",
      "start": 59278603,
      "end": 59279174
    }, {
      "filename": "/Res/test/overrun.txt",
      "start": 59279174,
      "end": 59279595
    }, {
      "filename": "/Res/test/ovinize.txt",
      "start": 59279595,
      "end": 59279903
    }, {
      "filename": "/Res/test/ovinize2.txt",
      "start": 59279903,
      "end": 59280258
    }, {
      "filename": "/Res/test/paradise_mantle.txt",
      "start": 59280258,
      "end": 59280636
    }, {
      "filename": "/Res/test/paralysis.txt",
      "start": 59280636,
      "end": 59281084
    }, {
      "filename": "/Res/test/paralysis2.txt",
      "start": 59281084,
      "end": 59281725
    }, {
      "filename": "/Res/test/pattern_of_rebirth.txt",
      "start": 59281725,
      "end": 59282326
    }, {
      "filename": "/Res/test/persuasion.txt",
      "start": 59282326,
      "end": 59282621
    }, {
      "filename": "/Res/test/phytohydra.txt",
      "start": 59282621,
      "end": 59282992
    }, {
      "filename": "/Res/test/pillory_of_the_sleepless1_i188.txt",
      "start": 59282992,
      "end": 59283527
    }, {
      "filename": "/Res/test/pillory_of_the_sleepless2_i188.txt",
      "start": 59283527,
      "end": 59284062
    }, {
      "filename": "/Res/test/pillory_of_the_sleepless3_i188.txt",
      "start": 59284062,
      "end": 59284587
    }, {
      "filename": "/Res/test/pillory_of_the_sleepless4_i188.txt",
      "start": 59284587,
      "end": 59285107
    }, {
      "filename": "/Res/test/plague_rats.txt",
      "start": 59285107,
      "end": 59285379
    }, {
      "filename": "/Res/test/pledge_protection.txt",
      "start": 59285379,
      "end": 59286902
    }, {
      "filename": "/Res/test/plumes_of_peace_i260.txt",
      "start": 59286902,
      "end": 59287257
    }, {
      "filename": "/Res/test/pouncing_jaguar_i425.txt",
      "start": 59287257,
      "end": 59287633
    }, {
      "filename": "/Res/test/power_armor.txt",
      "start": 59287633,
      "end": 59288248
    }, {
      "filename": "/Res/test/previousbattlefield.txt",
      "start": 59288248,
      "end": 59289354
    }, {
      "filename": "/Res/test/primeval_titan_1.txt",
      "start": 59289354,
      "end": 59289786
    }, {
      "filename": "/Res/test/primeval_titan_2.txt",
      "start": 59289786,
      "end": 59290190
    }, {
      "filename": "/Res/test/promise_of_bunrei_i305.txt",
      "start": 59290190,
      "end": 59290552
    }, {
      "filename": "/Res/test/prosperity.txt",
      "start": 59290552,
      "end": 59290902
    }, {
      "filename": "/Res/test/protomatter_powder.txt",
      "start": 59290902,
      "end": 59291211
    }, {
      "filename": "/Res/test/prowess_of_the_fair.txt",
      "start": 59291211,
      "end": 59291574
    }, {
      "filename": "/Res/test/prowess_of_the_fair2.txt",
      "start": 59291574,
      "end": 59291866
    }, {
      "filename": "/Res/test/prowess_of_the_fair3.txt",
      "start": 59291866,
      "end": 59292185
    }, {
      "filename": "/Res/test/pygmy_troll.txt",
      "start": 59292185,
      "end": 59292870
    }, {
      "filename": "/Res/test/pyknite_i426.txt",
      "start": 59292870,
      "end": 59293198
    }, {
      "filename": "/Res/test/pyroclasm.txt",
      "start": 59293198,
      "end": 59293539
    }, {
      "filename": "/Res/test/quick_sliver_FORCEDALIVE.txt",
      "start": 59293539,
      "end": 59293981
    }, {
      "filename": "/Res/test/quilled_sliver.txt",
      "start": 59293981,
      "end": 59294462
    }, {
      "filename": "/Res/test/rain_of_filth_i206.txt",
      "start": 59294462,
      "end": 59294778
    }, {
      "filename": "/Res/test/rain_of_filth_i283.txt",
      "start": 59294778,
      "end": 59295098
    }, {
      "filename": "/Res/test/rainbow_efreet_phase_out.txt",
      "start": 59295098,
      "end": 59295472
    }, {
      "filename": "/Res/test/rakdos_pit_dragon_i555_1.txt",
      "start": 59295472,
      "end": 59295950
    }, {
      "filename": "/Res/test/rakdos_pit_dragon_i555_2.txt",
      "start": 59295950,
      "end": 59296505
    }, {
      "filename": "/Res/test/rakdos_pit_dragon_i555_3.txt",
      "start": 59296505,
      "end": 59297033
    }, {
      "filename": "/Res/test/rakdos_pit_dragon_i555_4.txt",
      "start": 59297033,
      "end": 59297530
    }, {
      "filename": "/Res/test/rampant_growth.txt",
      "start": 59297530,
      "end": 59297831
    }, {
      "filename": "/Res/test/rancid_earth_with_threshold.txt",
      "start": 59297831,
      "end": 59298312
    }, {
      "filename": "/Res/test/rancid_earth_without_threshold.txt",
      "start": 59298312,
      "end": 59298737
    }, {
      "filename": "/Res/test/rancor.txt",
      "start": 59298737,
      "end": 59299098
    }, {
      "filename": "/Res/test/rancor_i749.txt",
      "start": 59299098,
      "end": 59299616
    }, {
      "filename": "/Res/test/ray_of_command.txt",
      "start": 59299616,
      "end": 59300078
    }, {
      "filename": "/Res/test/ray_of_command_i176.txt",
      "start": 59300078,
      "end": 59300766
    }, {
      "filename": "/Res/test/razor_golem.txt",
      "start": 59300766,
      "end": 59301157
    }, {
      "filename": "/Res/test/razor_hippogriff.txt",
      "start": 59301157,
      "end": 59301615
    }, {
      "filename": "/Res/test/reclusive_wight.txt",
      "start": 59301615,
      "end": 59301821
    }, {
      "filename": "/Res/test/reclusive_wight2.txt",
      "start": 59301821,
      "end": 59302066
    }, {
      "filename": "/Res/test/recover.txt",
      "start": 59302066,
      "end": 59302394
    }, {
      "filename": "/Res/test/regal_force.txt",
      "start": 59302394,
      "end": 59302794
    }, {
      "filename": "/Res/test/reinforcements_1.txt",
      "start": 59302794,
      "end": 59303223
    }, {
      "filename": "/Res/test/resounding_roar.txt",
      "start": 59303223,
      "end": 59303587
    }, {
      "filename": "/Res/test/restinpeace.txt",
      "start": 59303587,
      "end": 59303969
    }, {
      "filename": "/Res/test/resurrection.txt",
      "start": 59303969,
      "end": 59304238
    }, {
      "filename": "/Res/test/resuscitate_i210.txt",
      "start": 59304238,
      "end": 59304651
    }, {
      "filename": "/Res/test/righteous_cause.txt",
      "start": 59304651,
      "end": 59305056
    }, {
      "filename": "/Res/test/rise_from_the_grave.txt",
      "start": 59305056,
      "end": 59306111
    }, {
      "filename": "/Res/test/rockslide_elemental.txt",
      "start": 59306111,
      "end": 59306381
    }, {
      "filename": "/Res/test/rootwalla.txt",
      "start": 59306381,
      "end": 59306813
    }, {
      "filename": "/Res/test/royal_assassin.txt",
      "start": 59306813,
      "end": 59307097
    }, {
      "filename": "/Res/test/sacred_foundry_i275.txt",
      "start": 59307097,
      "end": 59307437
    }, {
      "filename": "/Res/test/safe passage.txt",
      "start": 59307437,
      "end": 59307987
    }, {
      "filename": "/Res/test/safehold_duo.txt",
      "start": 59307987,
      "end": 59308455
    }, {
      "filename": "/Res/test/samite_healer.txt",
      "start": 59308455,
      "end": 59308869
    }, {
      "filename": "/Res/test/scourge_of_kher_ridges.txt",
      "start": 59308869,
      "end": 59309464
    }, {
      "filename": "/Res/test/scourge_of_kher_ridges2.txt",
      "start": 59309464,
      "end": 59310130
    }, {
      "filename": "/Res/test/scourglass.txt",
      "start": 59310130,
      "end": 59310393
    }, {
      "filename": "/Res/test/scouts_warning.txt",
      "start": 59310393,
      "end": 59311094
    }, {
      "filename": "/Res/test/scute_mob.txt",
      "start": 59311094,
      "end": 59311711
    }, {
      "filename": "/Res/test/sedge_sliver.txt",
      "start": 59311711,
      "end": 59312019
    }, {
      "filename": "/Res/test/seedcradle_witch.txt",
      "start": 59312019,
      "end": 59312520
    }, {
      "filename": "/Res/test/seismic_assault.txt",
      "start": 59312520,
      "end": 59312811
    }, {
      "filename": "/Res/test/seismic_spike_i191.txt",
      "start": 59312811,
      "end": 59313107
    }, {
      "filename": "/Res/test/selesnya_guildmage.txt",
      "start": 59313107,
      "end": 59313679
    }, {
      "filename": "/Res/test/setpower_settoughness.txt",
      "start": 59313679,
      "end": 59314198
    }, {
      "filename": "/Res/test/shard_volley.txt",
      "start": 59314198,
      "end": 59314768
    }, {
      "filename": "/Res/test/shepherd_of_rot.txt",
      "start": 59314768,
      "end": 59315032
    }, {
      "filename": "/Res/test/shimmer_myr_FORCEDALIVE.txt",
      "start": 59315032,
      "end": 59315595
    }, {
      "filename": "/Res/test/shivan_hellkite.txt",
      "start": 59315595,
      "end": 59316062
    }, {
      "filename": "/Res/test/shock.txt",
      "start": 59316062,
      "end": 59316332
    }, {
      "filename": "/Res/test/shock2.txt",
      "start": 59316332,
      "end": 59316652
    }, {
      "filename": "/Res/test/siege_gang_commander.txt",
      "start": 59316652,
      "end": 59317227
    }, {
      "filename": "/Res/test/sigil_captain_i467.txt",
      "start": 59317227,
      "end": 59317601
    }, {
      "filename": "/Res/test/silence.txt",
      "start": 59317601,
      "end": 59318007
    }, {
      "filename": "/Res/test/silent_arbiter.txt",
      "start": 59318007,
      "end": 59318492
    }, {
      "filename": "/Res/test/silver_seraph_i300.txt",
      "start": 59318492,
      "end": 59319113
    }, {
      "filename": "/Res/test/simic_initiate.txt",
      "start": 59319113,
      "end": 59319417
    }, {
      "filename": "/Res/test/skullcage0_i239.txt",
      "start": 59319417,
      "end": 59319947
    }, {
      "filename": "/Res/test/skullcage1_i239.txt",
      "start": 59319947,
      "end": 59320501
    }, {
      "filename": "/Res/test/skullcage2_i239.txt",
      "start": 59320501,
      "end": 59321070
    }, {
      "filename": "/Res/test/skullcage3_i239.txt",
      "start": 59321070,
      "end": 59321649
    }, {
      "filename": "/Res/test/skullcage4_i239.txt",
      "start": 59321649,
      "end": 59322242
    }, {
      "filename": "/Res/test/skullcage5_i239.txt",
      "start": 59322242,
      "end": 59322855
    }, {
      "filename": "/Res/test/skullcage6_i239.txt",
      "start": 59322855,
      "end": 59323496
    }, {
      "filename": "/Res/test/skullcage7_i239.txt",
      "start": 59323496,
      "end": 59324157
    }, {
      "filename": "/Res/test/skullclamp.txt",
      "start": 59324157,
      "end": 59324655
    }, {
      "filename": "/Res/test/skullclamp2_i439.txt",
      "start": 59324655,
      "end": 59325165
    }, {
      "filename": "/Res/test/slate_of_ancestry.txt",
      "start": 59325165,
      "end": 59325685
    }, {
      "filename": "/Res/test/sleeper_agent.txt",
      "start": 59325685,
      "end": 59325951
    }, {
      "filename": "/Res/test/slith_bloodletter.txt",
      "start": 59325951,
      "end": 59326427
    }, {
      "filename": "/Res/test/sneak_attack.txt",
      "start": 59326427,
      "end": 59326880
    }, {
      "filename": "/Res/test/solfatara.txt",
      "start": 59326880,
      "end": 59327302
    }, {
      "filename": "/Res/test/soul's grace_POWERLIFEGAIN.txt",
      "start": 59327302,
      "end": 59327638
    }, {
      "filename": "/Res/test/soulblast.txt",
      "start": 59327638,
      "end": 59328043
    }, {
      "filename": "/Res/test/souls_attendant_i489.txt",
      "start": 59328043,
      "end": 59328404
    }, {
      "filename": "/Res/test/spark_elemental.txt",
      "start": 59328404,
      "end": 59328700
    }, {
      "filename": "/Res/test/spectral_shield_CANTBETARGETOF.txt",
      "start": 59328700,
      "end": 59329380
    }, {
      "filename": "/Res/test/spell_rupture.txt",
      "start": 59329380,
      "end": 59329844
    }, {
      "filename": "/Res/test/spell_rupture_2.txt",
      "start": 59329844,
      "end": 59330268
    }, {
      "filename": "/Res/test/sphinx_summoner.txt",
      "start": 59330268,
      "end": 59330811
    }, {
      "filename": "/Res/test/spirit_link.txt",
      "start": 59330811,
      "end": 59331205
    }, {
      "filename": "/Res/test/spirit_link_i173.txt",
      "start": 59331205,
      "end": 59331768
    }, {
      "filename": "/Res/test/spitting_earth.txt",
      "start": 59331768,
      "end": 59332118
    }, {
      "filename": "/Res/test/spitting_image.txt",
      "start": 59332118,
      "end": 59332584
    }, {
      "filename": "/Res/test/spoils_of_evil.txt",
      "start": 59332584,
      "end": 59332999
    }, {
      "filename": "/Res/test/spore_frog.txt",
      "start": 59332999,
      "end": 59333649
    }, {
      "filename": "/Res/test/stacking_flanking.txt",
      "start": 59333649,
      "end": 59334127
    }, {
      "filename": "/Res/test/stasis.txt",
      "start": 59334127,
      "end": 59334501
    }, {
      "filename": "/Res/test/steelclad_serpent1.txt",
      "start": 59334501,
      "end": 59334748
    }, {
      "filename": "/Res/test/steelclad_serpent2.txt",
      "start": 59334748,
      "end": 59335052
    }, {
      "filename": "/Res/test/stillmoon_cavalier.txt",
      "start": 59335052,
      "end": 59335713
    }, {
      "filename": "/Res/test/stonebrow2.txt",
      "start": 59335713,
      "end": 59336207
    }, {
      "filename": "/Res/test/stonebrow_i159.txt",
      "start": 59336207,
      "end": 59336549
    }, {
      "filename": "/Res/test/stronghold_discipline.txt",
      "start": 59336549,
      "end": 59336937
    }, {
      "filename": "/Res/test/sun_titan_1.txt",
      "start": 59336937,
      "end": 59337294
    }, {
      "filename": "/Res/test/sun_titan_2.txt",
      "start": 59337294,
      "end": 59337685
    }, {
      "filename": "/Res/test/sword_to_plowshares.txt",
      "start": 59337685,
      "end": 59338032
    }, {
      "filename": "/Res/test/sylvan_basilisk_i182.txt",
      "start": 59338032,
      "end": 59339382
    }, {
      "filename": "/Res/test/sylvan_scrying_i195.txt",
      "start": 59339382,
      "end": 59339844
    }, {
      "filename": "/Res/test/symbiotic_wurm.txt",
      "start": 59339844,
      "end": 59340548
    }, {
      "filename": "/Res/test/tangle_golem.txt",
      "start": 59340548,
      "end": 59340926
    }, {
      "filename": "/Res/test/tanglesap.txt",
      "start": 59340926,
      "end": 59341464
    }, {
      "filename": "/Res/test/telekinetic_sliver.txt",
      "start": 59341464,
      "end": 59341872
    }, {
      "filename": "/Res/test/terror.txt",
      "start": 59341872,
      "end": 59342106
    }, {
      "filename": "/Res/test/terror2.txt",
      "start": 59342106,
      "end": 59342364
    }, {
      "filename": "/Res/test/thallid.txt",
      "start": 59342364,
      "end": 59342623
    }, {
      "filename": "/Res/test/the_tabernacle_at_pendrell_vale.txt",
      "start": 59342623,
      "end": 59343138
    }, {
      "filename": "/Res/test/thelon_of_havenwood.txt",
      "start": 59343138,
      "end": 59343563
    }, {
      "filename": "/Res/test/thraximundar.txt",
      "start": 59343563,
      "end": 59343888
    }, {
      "filename": "/Res/test/threaten.txt",
      "start": 59343888,
      "end": 59344214
    }, {
      "filename": "/Res/test/throne_of_bone.txt",
      "start": 59344214,
      "end": 59344549
    }, {
      "filename": "/Res/test/thunder-thrash_elder.txt",
      "start": 59344549,
      "end": 59345090
    }, {
      "filename": "/Res/test/tidal_warrior_i646.txt",
      "start": 59345090,
      "end": 59345406
    }, {
      "filename": "/Res/test/tidal_warrior_i649.txt",
      "start": 59345406,
      "end": 59345774
    }, {
      "filename": "/Res/test/tidal_warrior_i652.txt",
      "start": 59345774,
      "end": 59346184
    }, {
      "filename": "/Res/test/titanic_ultimatum.txt",
      "start": 59346184,
      "end": 59346728
    }, {
      "filename": "/Res/test/tokenizer.txt",
      "start": 59346728,
      "end": 59347224
    }, {
      "filename": "/Res/test/tokenizer2.txt",
      "start": 59347224,
      "end": 59347865
    }, {
      "filename": "/Res/test/torture.txt",
      "start": 59347865,
      "end": 59348263
    }, {
      "filename": "/Res/test/toymaker.txt",
      "start": 59348263,
      "end": 59348839
    }, {
      "filename": "/Res/test/tranquil_domain.txt",
      "start": 59348839,
      "end": 59349170
    }, {
      "filename": "/Res/test/turn_to_slag.txt",
      "start": 59349170,
      "end": 59349629
    }, {
      "filename": "/Res/test/turn_to_slag2.txt",
      "start": 59349629,
      "end": 59350061
    }, {
      "filename": "/Res/test/twinstrike.txt",
      "start": 59350061,
      "end": 59350453
    }, {
      "filename": "/Res/test/twinstrike2.txt",
      "start": 59350453,
      "end": 59350856
    }, {
      "filename": "/Res/test/twinstrike3.txt",
      "start": 59350856,
      "end": 59351229
    }, {
      "filename": "/Res/test/twitch.txt",
      "start": 59351229,
      "end": 59352246
    }, {
      "filename": "/Res/test/uncle_istvan.txt",
      "start": 59352246,
      "end": 59352633
    }, {
      "filename": "/Res/test/undermine_i408.txt",
      "start": 59352633,
      "end": 59352935
    }, {
      "filename": "/Res/test/underworld_dreams.txt",
      "start": 59352935,
      "end": 59353145
    }, {
      "filename": "/Res/test/unearth1.txt",
      "start": 59353145,
      "end": 59353719
    }, {
      "filename": "/Res/test/unearth2.txt",
      "start": 59353719,
      "end": 59354368
    }, {
      "filename": "/Res/test/unearth3.txt",
      "start": 59354368,
      "end": 59354981
    }, {
      "filename": "/Res/test/unstable_mutation.txt",
      "start": 59354981,
      "end": 59355467
    }, {
      "filename": "/Res/test/unstable_mutation2.txt",
      "start": 59355467,
      "end": 59356422
    }, {
      "filename": "/Res/test/unwilling_recruit.txt",
      "start": 59356422,
      "end": 59357045
    }, {
      "filename": "/Res/test/urzas_lands.txt",
      "start": 59357045,
      "end": 59357540
    }, {
      "filename": "/Res/test/urzas_lands2.txt",
      "start": 59357540,
      "end": 59358104
    }, {
      "filename": "/Res/test/urzas_mine_i287.txt",
      "start": 59358104,
      "end": 59358463
    }, {
      "filename": "/Res/test/vampire_bats.txt",
      "start": 59358463,
      "end": 59359032
    }, {
      "filename": "/Res/test/vampiric_link.txt",
      "start": 59359032,
      "end": 59359394
    }, {
      "filename": "/Res/test/vanishing.txt",
      "start": 59359394,
      "end": 59359605
    }, {
      "filename": "/Res/test/vendetta_TOUGHNESSLIFELOSS.txt",
      "start": 59359605,
      "end": 59359894
    }, {
      "filename": "/Res/test/vesuva_landlimit_i718.txt",
      "start": 59359894,
      "end": 59360234
    }, {
      "filename": "/Res/test/vine_dryad.txt",
      "start": 59360234,
      "end": 59360531
    }, {
      "filename": "/Res/test/volcanic_eruption.txt",
      "start": 59360531,
      "end": 59360830
    }, {
      "filename": "/Res/test/walking_wall.txt",
      "start": 59360830,
      "end": 59361239
    }, {
      "filename": "/Res/test/wall_of_diffusion.txt",
      "start": 59361239,
      "end": 59361558
    }, {
      "filename": "/Res/test/wall_of_diffusion2.txt",
      "start": 59361558,
      "end": 59361865
    }, {
      "filename": "/Res/test/warren_instigator.txt",
      "start": 59361865,
      "end": 59362319
    }, {
      "filename": "/Res/test/welkin_hawk.txt",
      "start": 59362319,
      "end": 59362565
    }, {
      "filename": "/Res/test/whispers_of_the_muse.txt",
      "start": 59362565,
      "end": 59362867
    }, {
      "filename": "/Res/test/white_knight1.txt",
      "start": 59362867,
      "end": 59363222
    }, {
      "filename": "/Res/test/windswept_heath.txt",
      "start": 59363222,
      "end": 59363699
    }, {
      "filename": "/Res/test/wontfix/angel_of_despair.txt",
      "start": 59363699,
      "end": 59364004
    }, {
      "filename": "/Res/test/wontfix/befoul.txt",
      "start": 59364004,
      "end": 59364241
    }, {
      "filename": "/Res/test/wontfix/bravado_i190.txt",
      "start": 59364241,
      "end": 59364933
    }, {
      "filename": "/Res/test/wontfix/disrupting_scepter_i163.txt",
      "start": 59364933,
      "end": 59365492
    }, {
      "filename": "/Res/test/wontfix/glimpse_of_nature_i186.txt",
      "start": 59365492,
      "end": 59366010
    }, {
      "filename": "/Res/test/wontfix/hammerfist_giant.txt",
      "start": 59366010,
      "end": 59366518
    }, {
      "filename": "/Res/test/wontfix/looming_hoverguard.txt",
      "start": 59366518,
      "end": 59366808
    }, {
      "filename": "/Res/test/wontfix/mind_rot.txt",
      "start": 59366808,
      "end": 59367059
    }, {
      "filename": "/Res/test/wontfix/ogre_gatecrasher.txt",
      "start": 59367059,
      "end": 59367342
    }, {
      "filename": "/Res/test/wontfix/psionic_sliver_i207.txt",
      "start": 59367342,
      "end": 59367688
    }, {
      "filename": "/Res/test/wontfix/spitting_hydra.txt",
      "start": 59367688,
      "end": 59368097
    }, {
      "filename": "/Res/test/wontfix/viridian_shaman.txt",
      "start": 59368097,
      "end": 59368409
    }, {
      "filename": "/Res/test/wrath_of_god.txt",
      "start": 59368409,
      "end": 59368748
    }, {
      "filename": "/Res/test/wrath_of_god2.txt",
      "start": 59368748,
      "end": 59369089
    }, {
      "filename": "/Res/test/wreak_havoc.txt",
      "start": 59369089,
      "end": 59369485
    }, {
      "filename": "/Res/test/zombie_master.txt",
      "start": 59369485,
      "end": 59369764
    }, {
      "filename": "/Res/test/zombify.txt",
      "start": 59369764,
      "end": 59370283
    }, {
      "filename": "/Res/themes/readme.txt",
      "start": 59370283,
      "end": 59370344
    } ],
    "remote_package_size": 59370344
  });
}))();

// end include: C:\Users\Admin\AppData\Local\Temp\tmpck2vvh20.js
var programArgs = [];

var thisProgram = "./this.program";

var quit_ = (status, toThrow) => {
  throw toThrow;
};

// In MODULARIZE mode _scriptName needs to be captured already at the very top of the page immediately when the page is parsed, so it is generated there
// before the page load. In non-MODULARIZE modes generate it here.
var _scriptName = globalThis.document?.currentScript?.src;

if (typeof __filename !== "undefined") {
  // Node
  _scriptName = __filename;
} else if (ENVIRONMENT_IS_WORKER) {
  _scriptName = self.location.href;
}

// `/` should be present at the end if `scriptDirectory` is not empty
var scriptDirectory = "";

function locateFile(path) {
  if (Module["locateFile"]) {
    return Module["locateFile"](path, scriptDirectory);
  }
  return scriptDirectory + path;
}

// Hooks that are implemented differently in different runtime environments.
var readAsync, readBinary;

if (ENVIRONMENT_IS_NODE) {
  // These modules will usually be used on Node.js. Load them eagerly to avoid
  // the complexity of lazy-loading.
  var fs = require("node:fs");
  scriptDirectory = __dirname + "/";
  // include: node_shell_read.js
  readBinary = filename => {
    // We need to re-wrap `file://` strings to URLs.
    filename = isFileURI(filename) ? new URL(filename) : filename;
    var ret = fs.readFileSync(filename);
    return ret;
  };
  readAsync = async (filename, binary = true) => {
    // See the comment in the `readBinary` function.
    filename = isFileURI(filename) ? new URL(filename) : filename;
    var ret = fs.readFileSync(filename, binary ? undefined : "utf8");
    return ret;
  };
  // end include: node_shell_read.js
  if (process.argv.length > 1) {
    thisProgram = process.argv[1].replace(/\\/g, "/");
  }
  programArgs = process.argv.slice(2);
  // MODULARIZE will export the module in the proper place outside, we don't need to export here
  if (typeof module !== "undefined") {
    module["exports"] = Module;
  }
  quit_ = (status, toThrow) => {
    process.exitCode = status;
    throw toThrow;
  };
} else // Note that this includes Node.js workers when relevant (pthreads is enabled).
// Node.js workers are detected as a combination of ENVIRONMENT_IS_WORKER and
// ENVIRONMENT_IS_NODE.
if (ENVIRONMENT_IS_WEB || ENVIRONMENT_IS_WORKER) {
  try {
    scriptDirectory = new URL(".", _scriptName).href;
  } catch {}
  // Differentiate the Web Worker from the Node Worker case, as reading must
  // be done differently.
  if (!ENVIRONMENT_IS_NODE) {
    // include: web_or_worker_shell_read.js
    if (ENVIRONMENT_IS_WORKER) {
      readBinary = url => {
        var xhr = new XMLHttpRequest;
        xhr.open("GET", url, false);
        xhr.responseType = "arraybuffer";
        xhr.send(null);
        return new Uint8Array(/** @type{!ArrayBuffer} */ (xhr.response));
      };
    }
    readAsync = async url => {
      // Fetch has some additional restrictions over XHR, like it can't be used on a file:// url.
      // See https://github.com/github/fetch/pull/92#issuecomment-140665932
      // Cordova or Electron apps are typically loaded from a file:// url.
      // So use XHR on webview if URL is a file URL.
      if (isFileURI(url)) {
        return new Promise((resolve, reject) => {
          var xhr = new XMLHttpRequest;
          xhr.open("GET", url, true);
          xhr.responseType = "arraybuffer";
          xhr.onload = () => {
            if (xhr.status == 200 || (xhr.status == 0 && xhr.response)) {
              // file URLs can return 0
              resolve(xhr.response);
              return;
            }
            reject(xhr.status);
          };
          xhr.onerror = reject;
          xhr.send(null);
        });
      }
      var response = await fetch(url, {
        credentials: "same-origin"
      });
      if (response.ok) {
        return response.arrayBuffer();
      }
      throw new Error(response.status + " : " + response.url);
    };
  }
} else {}

// Set up the out() and err() hooks, which are how we can print to stdout or
// stderr, respectively.
// Normally just binding console.log/console.error here works fine, but
// under node (with workers) we see missing/out-of-order messages so route
// directly to stdout and stderr.
// See https://github.com/emscripten-core/emscripten/issues/14804
var defaultPrint = console.log.bind(console);

var defaultPrintErr = console.error.bind(console);

if (ENVIRONMENT_IS_NODE) {
  var utils = require("node:util");
  var stringify = a => typeof a === "object" ? utils.inspect(a) : a;
  defaultPrint = (...args) => fs.writeSync(1, args.map(stringify).join(" ") + "\n");
  defaultPrintErr = (...args) => fs.writeSync(2, args.map(stringify).join(" ") + "\n");
}

var out = defaultPrint;

var err = defaultPrintErr;

// end include: shell.js
// include: preamble.js
// === Preamble library stuff ===
// Documentation for the public APIs defined in this file must be updated in:
//    site/source/docs/api_reference/preamble.js.rst
// A prebuilt local version of the documentation is available at:
//    site/build/text/docs/api_reference/preamble.js.txt
// You can also build docs locally as HTML or other formats in site/
// An online HTML version (which may be of a different version of Emscripten)
//    is up at https://emscripten.org/docs/api_reference/preamble.js.html
var wasmBinary;

// Wasm globals
var wasmModule;

//========================================
// Runtime essentials
//========================================
// whether we are quitting the application. no code should run after this.
// set in exit() and abort()
var ABORT = false;

// set by exit() and abort().  Passed to 'onExit' handler.
// NOTE: This is also used as the process return code in shell environments
// but only when noExitRuntime is false.
var EXITSTATUS;

// In STRICT mode, we only define assert() when ASSERTIONS is set.  i.e. we
// don't define it at all in release modes.  This matches the behaviour of
// MINIMAL_RUNTIME.
// TODO(sbc): Make this the default even without STRICT enabled.
/** @type {function(*, string=)} */ function assert(condition, text) {
  if (!condition) {
    // This build was created without ASSERTIONS defined.  `assert()` should not
    // ever be called in this configuration but in case there are callers in
    // the wild leave this simple abort() implementation here for now.
    abort(text);
  }
}

/**
 * Indicates whether filename is delivered via file protocol (as opposed to http/https)
 * @noinline
 */ var isFileURI = filename => filename.startsWith("file://");

// include: runtime_common.js
// include: runtime_exceptions.js
// Base Emscripten EH error class
class EmscriptenEH {}

class EmscriptenSjLj extends EmscriptenEH {}

// end include: runtime_exceptions.js
// include: runtime_debug.js
// end include: runtime_debug.js
// Support for growable heap + pthreads, where the buffer may change, so JS views
// must be updated.
function growMemViews() {
  // `updateMemoryViews` updates all the views simultaneously, so it's enough to check any of them.
  if (wasmMemory.buffer != HEAP8.buffer) {
    updateMemoryViews();
  }
}

if (ENVIRONMENT_IS_NODE && (ENVIRONMENT_IS_PTHREAD)) {
  // Create as web-worker-like an environment as we can.
  globalThis.self = globalThis;
  var parentPort = worker_threads.parentPort;
  // Deno and Bun already have `postMessage` defined on the global scope and
  // deliver messages to `globalThis.onmessage`, so we must not duplicate that
  // behavior here if `postMessage` is already present.
  if (!globalThis.postMessage) {
    parentPort.on("message", msg => globalThis.onmessage?.({
      data: msg
    }));
    globalThis.postMessage = msg => parentPort.postMessage(msg);
  }
  // Node.js Workers do not pass postMessage()s and uncaught exception events to the parent
  // thread necessarily in the same order where they were generated in sequential program order.
  // See https://github.com/nodejs/node/issues/59617
  // To remedy this, capture all uncaughtExceptions in the Worker, and sequentialize those over
  // to the same postMessage pipe that other messages use.
  process.on("uncaughtException", err => {
    postMessage({
      cmd: CMD_UNCAUGHT_EXN,
      error: err
    });
    // Also shut down the Worker to match the same semantics as if this uncaughtException
    // handler was not registered.
    // (n.b. this will not shut down the whole Node.js app process, but just the Worker)
    process.exit(1);
  });
}

// Memory management
var runtimeInitialized = false;

// When ALLOW_MEMORY_GROWTH is enabled, the conversion from Wasm
// memory to ArrayBuffer requires some additional logic.
function getMemoryBuffer() {
  return wasmMemory.buffer;
}

function updateMemoryViews() {
  // If we already have a heap that is resizeable/growable buffer we don't
  // need to do anything in updateMemoryViews.
  if (HEAP8?.buffer?.growable) return;
  var b = getMemoryBuffer();
  HEAP8 = new Int8Array(b);
  HEAP16 = new Int16Array(b);
  HEAPU8 = new Uint8Array(b);
  HEAPU16 = new Uint16Array(b);
  HEAP32 = new Int32Array(b);
  HEAPU32 = new Uint32Array(b);
  HEAPF32 = new Float32Array(b);
  HEAPF64 = new Float64Array(b);
  HEAP64 = new BigInt64Array(b);
}

// In non-standalone/normal mode, we create the memory here.
// include: runtime_init_memory.js
// Create the wasm memory. (Note: this only applies if IMPORTED_MEMORY is defined)
function initMemory() {
  if ((ENVIRONMENT_IS_PTHREAD)) {
    return;
  }
  {
    var INITIAL_MEMORY = 268435456;
    /** @suppress {checkTypes} */ wasmMemory = new WebAssembly.Memory({
      "initial": INITIAL_MEMORY / 65536,
      // In theory we should not need to emit the maximum if we want "unlimited"
      // or 4GB of memory, but VMs error on that atm, see
      // https://github.com/emscripten-core/emscripten/issues/14130
      // And in the pthreads case we definitely need to emit a maximum. So
      // always emit one.
      "maximum": 32768,
      "shared": true
    });
  }
  updateMemoryViews();
}

// end include: runtime_init_memory.js
// include: memoryprofiler.js
// end include: memoryprofiler.js
// end include: runtime_common.js
function preRun() {
  var preRun = Module["preRun"];
  if (preRun) {
    if (typeof preRun === "function") preRun = [ preRun ];
    onPreRuns.push(...preRun);
  }
  // Begin ATPRERUNS hooks
  callRuntimeCallbacks(onPreRuns);
}

function initRuntime() {
  runtimeInitialized = true;
  if (ENVIRONMENT_IS_PTHREAD) return;
  // Begin ATINITS hooks
  if (!Module["noFSInit"] && !FS.initialized) FS.init();
  TTY.init();
  // End ATINITS hooks
  wasmExports["__wasm_call_ctors"]();
  // Begin ATPOSTCTORS hooks
  FS.ignorePermissions = false;
}

function postRun() {
  var postRun = Module["postRun"];
  if (postRun) {
    if (typeof postRun === "function") postRun = [ postRun ];
    onPostRuns.push(...postRun);
  }
  // Begin ATPOSTRUNS hooks
  callRuntimeCallbacks(onPostRuns);
}

/**
 * @param {string|number=} what
 */ function abort(what) {
  Module["onAbort"]?.(what);
  what = `Aborted(${what})`;
  // TODO(sbc): Should we remove printing and leave it up to whoever
  // catches the exception?
  err(what);
  ABORT = true;
  what += ". Build with -sASSERTIONS for more info.";
  // Use a wasm runtime error, because a JS error might be seen as a foreign
  // exception, which means we'd run destructors on it. We need the error to
  // simply make the program stop.
  // FIXME This approach does not work in Wasm EH because it currently does not assume
  // all RuntimeErrors are from traps; it decides whether a RuntimeError is from
  // a trap or not based on a hidden field within the object. So at the moment
  // we don't have a way of throwing a wasm trap from JS. TODO Make a JS API that
  // allows this in the wasm spec.
  throw new WebAssembly.RuntimeError(what);
}

var wasmBinaryFile;

function findWasmBinary() {
  return locateFile("wagic.wasm");
}

function getBinarySync(file) {
  if (readBinary) {
    return readBinary(file);
  }
  // Throwing a plain string here, even though it not normally advisable since
  // this gets turning into an `abort` in instantiateArrayBuffer.
  throw "both async and sync fetching of the wasm failed";
}

async function getWasmBinary(binaryFile) {
  // If we don't have the binary yet, load it asynchronously using readAsync.
  if (!wasmBinary) {
    // Fetch the binary using readAsync
    try {
      // Await so a rejection is caught and falls back to getBinarySync.
      return await readAsync(binaryFile);
    } catch {}
  }
  // Otherwise, getBinarySync should be able to get it synchronously
  return getBinarySync(binaryFile);
}

async function instantiateArrayBuffer(binaryFile, imports) {
  try {
    var binary = await getWasmBinary(binaryFile);
    var instance = await WebAssembly.instantiate(binary, imports);
    return instance;
  } catch (reason) {
    err(`failed to asynchronously prepare wasm: ${reason}`);
    abort(reason);
  }
}

async function instantiateAsync(binary, binaryFile, imports) {
  if (!binary && !isFileURI(binaryFile) && !ENVIRONMENT_IS_NODE) {
    try {
      var response = fetch(binaryFile, {
        credentials: "same-origin"
      });
      var instantiationResult = await WebAssembly.instantiateStreaming(response, imports);
      return instantiationResult;
    } catch (reason) {
      // We expect the most common failure cause to be a bad MIME type for the binary,
      // in which case falling back to ArrayBuffer instantiation should work.
      err(`wasm streaming compile failed: ${reason}`);
      err("falling back to ArrayBuffer instantiation");
    }
  }
  return instantiateArrayBuffer(binaryFile, imports);
}

function getWasmImports() {
  assignWasmImports();
  // prepare imports
  var imports = {
    "env": wasmImports,
    "wasi_snapshot_preview1": wasmImports
  };
  return imports;
}

// Create the wasm instance.
// Receives the wasm imports, returns the exports.
async function createWasm() {
  // Load the wasm module and create an instance of using native support in the JS engine.
  // handle a generated wasm instance, receiving its exports and
  // performing other necessary setup
  function receiveInstance(instance) {
    wasmExports = instance.exports;
    registerTLSInit(wasmExports["_emscripten_tls_init"]);
    assignWasmExports(wasmExports);
    return wasmExports;
  }
  var info = getWasmImports();
  // User shell pages can write their own Module.instantiateWasm = function(imports, successCallback) callback
  // to manually instantiate the Wasm module themselves. This allows pages to
  // run the instantiation parallel to any other async startup actions they are
  // performing.
  // Also pthreads and wasm workers initialize the wasm instance through this
  // path.
  var instantiateWasm = Module["instantiateWasm"];
  if (instantiateWasm) {
    return new Promise(resolve => {
      instantiateWasm(info, (inst, mod) => {
        wasmModule = mod;
        resolve(receiveInstance(inst));
      });
    });
  }
  if ((ENVIRONMENT_IS_PTHREAD)) {
    // Instantiate from the module that was received via postMessage from
    // the main thread. We can just use sync instantiation in the worker.
    var instance = new WebAssembly.Instance(wasmModule, getWasmImports());
    return receiveInstance(instance);
  }
  wasmBinaryFile ??= findWasmBinary();
  var result = await instantiateAsync(wasmBinary, wasmBinaryFile, info);
  wasmModule = result.module;
  return receiveInstance(result.instance);
}

// end include: preamble.js
// Begin JS library code
const CMD_CALL_HANDLER = 9;

const CMD_CHECK_MAILBOX = 4;

const CMD_LOAD = 1;

const CMD_LOADED = 3;

const CMD_RUN = 2;

const CMD_UNCAUGHT_EXN = 8;

class ExitStatus {
  name="ExitStatus";
  constructor(status) {
    this.message = `Program terminated with exit(${status})`;
    this.status = status;
  }
}

/** @type {!Int8Array} */ var HEAP8;

const CMD_CLEANUP_THREAD = 6;

const CMD_SPAWN_THREAD = 5;

/** @type {!Int32Array} */ var HEAP32;

var callRuntimeCallbacks = callbacks => {
  while (callbacks.length > 0) {
    // Pass the module as the first argument.
    callbacks.shift()(Module);
  }
};

var onPreRuns = [];

var addOnPreRun = cb => onPreRuns.push(cb);

var dependenciesPromise = null;

var dependenciesPromiseResolve = null;

var resolveRunDependencies = async () => dependenciesPromise;

var runDependencies = 0;

var removeRunDependency = id => {
  runDependencies--;
  Module["monitorRunDependencies"]?.(runDependencies);
  if (!runDependencies) {
    dependenciesPromiseResolve();
  }
};

var addRunDependency = id => {
  if (!runDependencies) {
    dependenciesPromise = new Promise(resolve => dependenciesPromiseResolve = resolve);
  }
  runDependencies++;
  Module["monitorRunDependencies"]?.(runDependencies);
};

var handleException = e => {
  // Certain exception types we do not treat as errors since they are used for
  // internal control flow.
  // 1. ExitStatus, which is thrown by exit()
  // 2. "unwind", which is thrown by emscripten_unwind_to_js_event_loop() and others
  //    that wish to return to JS event loop.
  if (e instanceof ExitStatus || e == "unwind") {
    return EXITSTATUS;
  }
  quit_(1, e);
};

var runtimeKeepaliveCounter = 0;

var keepRuntimeAlive = () => noExitRuntime || runtimeKeepaliveCounter > 0;

/** not-@type {!BigInt64Array} */ var HEAP64;

/** @type {!Float64Array} */ var HEAPF64;

var stackAlloc = sz => __emscripten_stack_alloc(sz);

var serializeProxiedArgs = callArgs => {
  var bufSize = 8 * callArgs.length * 2;
  var args = stackAlloc(bufSize);
  var b = ((args) >> 3);
  for (var arg of callArgs) {
    if (typeof arg === "bigint") {
      // The prefix is non-zero to indicate a bigint.
      (growMemViews(), HEAP64)[b++] = 1n;
      (growMemViews(), HEAP64)[b++] = arg;
    } else {
      // The prefix is zero to indicate a JS Number.
      (growMemViews(), HEAP64)[b++] = 0n;
      (growMemViews(), HEAPF64)[b++] = arg;
    }
  }
  return [ args, bufSize ];
};

var stackRestore = val => __emscripten_stack_restore(val);

var stackSave = () => _emscripten_stack_get_current();

var withStackSave = f => {
  var stack = stackSave();
  var ret = f();
  stackRestore(stack);
  return ret;
};

/** @type{function(number, (number|boolean), ...number)} */ var proxyToMainThread = (funcIndex, emAsmAddr, proxyMode, ...callArgs) => withStackSave(() => {
  var [bufPtr, bufSize] = serializeProxiedArgs(callArgs);
  return __emscripten_run_js_on_main_thread(funcIndex, emAsmAddr, bufSize, bufPtr, proxyMode);
});

function exitOnMainThread(returnCode) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(0, 0, 0, returnCode);
  _exit(returnCode);
}

function _proc_exit(code) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(1, 0, 1, code);
  EXITSTATUS = code;
  if (!keepRuntimeAlive()) {
    PThread.terminateAllThreads();
    Module["onExit"]?.(code);
    ABORT = true;
  }
  quit_(code, new ExitStatus(code));
}

/** @param {boolean|number=} implicit */ var exitJS = (status, implicit) => {
  EXITSTATUS = status;
  if (ENVIRONMENT_IS_PTHREAD) {
    // implicit exit can never happen on a pthread
    // When running in a pthread we propagate the exit back to the main thread
    // where it can decide if the whole process should be shut down or not.
    // The pthread may have decided not to exit its own runtime, for example
    // because it runs a main loop, but that doesn't affect the main thread.
    exitOnMainThread(status);
    throw "unwind";
  }
  _proc_exit(status);
};

var maybeExit = () => {
  if (!keepRuntimeAlive()) {
    try {
      if (ENVIRONMENT_IS_PTHREAD) {
        // exit the current thread, but only if there is one active.
        // TODO(https://github.com/emscripten-core/emscripten/issues/25076):
        // Unify this check with the runtimeExited check above
        if (_pthread_self()) __emscripten_thread_exit(EXITSTATUS);
        return;
      }
      _exit(EXITSTATUS);
    } catch (e) {
      handleException(e);
    }
  }
};

var callUserCallback = (func, ...args) => {
  if (ABORT) {
    return;
  }
  try {
    return func(...args);
  } catch (e) {
    handleException(e);
  } finally {
    maybeExit();
  }
};

var waitAsyncPolyfilled = !Atomics.waitAsync;

var __emscripten_thread_mailbox_await = pthread_ptr => {
  if (!waitAsyncPolyfilled) {
    // Wait on the pthread's initial self-pointer field because it is easy and
    // safe to access from sending threads that need to notify the waiting
    // thread.
    // Note: Under wasm64 only the low 32-bit of the pthread_ptr are
    // read/compared here, but we don't actually care about the exact values
    // here as long as they match.
    var wait = Atomics.waitAsync((growMemViews(), HEAP32), ((pthread_ptr) >> 2), pthread_ptr);
    wait.value.then(checkMailbox);
    var waitingAsync = pthread_ptr + 144;
    Atomics.store((growMemViews(), HEAP32), ((waitingAsync) >> 2), 1);
  }
};

var checkMailbox = () => {
  // checkMailbox can be called after the pthread has shut down. See
  // Pthread.terminateRuntime().
  // In this case we return silently without re-registering using waitAsync.
  // Perhaps there is a more universal way we can detect runtime has exited.
  // TODO(https://github.com/emscripten-core/emscripten/issues/25076)
  var pthread_ptr = _pthread_self();
  if (!pthread_ptr) return;
  callUserCallback(() => {
    // If we are using Atomics.waitAsync as our notification mechanism, wait
    // for a notification before processing the mailbox to avoid missing any
    // work that could otherwise arrive after we've finished processing the
    // mailbox and before we're ready for the next notification.
    __emscripten_thread_mailbox_await(pthread_ptr);
    __emscripten_check_mailbox();
  });
};

var cleanupThread = pthread_ptr => {
  var worker = PThread.pthreads[pthread_ptr];
  PThread.returnWorkerToPool(worker);
};

const EAGAIN = 6;

var spawnThread = threadParams => {
  var worker = PThread.getNewWorker();
  if (!worker) {
    // No available workers in the PThread pool.
    return EAGAIN;
  }
  // Add to pthreads map
  PThread.pthreads[threadParams.pthread_ptr] = worker;
  worker.pthread_ptr = threadParams.pthread_ptr;
  var msg = {
    cmd: CMD_RUN,
    start_routine: threadParams.startRoutine,
    arg: threadParams.arg,
    pthread_ptr: threadParams.pthread_ptr
  };
  // Ask the worker to start executing its pthread entry point function.
  worker.postMessage(msg, threadParams.transferList);
  return 0;
};

var terminateWorker = worker => {
  worker.terminate();
  // terminate() can be asynchronous, so in theory the worker can continue
  // to run for some amount of time after termination.  However from our POV
  // the worker is now dead and we don't want to hear from it again, so we stub
  // out its message handler here.  This avoids having to check in each of
  // the onmessage handlers if the message was coming from a valid worker.
  worker.onmessage = e => {};
};

var wasmMemory;

var PThread = {
  unusedWorkers: [],
  tlsInitFunctions: [],
  pthreads: {},
  init() {
    if ((!(ENVIRONMENT_IS_PTHREAD))) {
      PThread.initMainThread();
    }
  },
  initMainThread() {
    var pthreadPoolSize = 2;
    // Start loading up the Worker pool, if requested.
    while (pthreadPoolSize--) {
      PThread.allocateUnusedWorker();
    }
    // MINIMAL_RUNTIME takes care of calling loadWasmModuleToAllWorkers
    // in postamble_minimal.js
    addOnPreRun(async () => {
      var pthreadPoolReady = PThread.loadWasmModuleToAllWorkers();
      addRunDependency("loading-workers");
      await pthreadPoolReady;
      removeRunDependency("loading-workers");
    });
  },
  terminateAllThreads: () => {
    // Attempt to kill all workers.  Sadly (at least on the web) there is no
    // way to terminate a worker synchronously, or to be notified when a
    // worker is actually terminated.  This means there is some risk that
    // pthreads will continue to be executing after `worker.terminate` has
    // returned.  For this reason, we don't call `returnWorkerToPool` here or
    // free the underlying pthread data structures.
    for (var worker of Object.values(PThread.pthreads)) {
      terminateWorker(worker);
    }
    for (var worker of PThread.unusedWorkers) {
      terminateWorker(worker);
    }
    PThread.unusedWorkers = [];
    PThread.pthreads = {};
  },
  clearMailboxAwait: pthread_ptr => {
    if (!waitAsyncPolyfilled) {
      Atomics.notify((growMemViews(), HEAP32), ((pthread_ptr) >> 2));
    }
  },
  terminateRuntime: () => {
    PThread.terminateAllThreads();
    var pthread_ptr = _pthread_self();
    ___set_thread_state(0, 0, 0, 1);
    PThread.clearMailboxAwait(pthread_ptr);
  },
  returnWorkerToPool: worker => {
    // We don't want to run main thread queued calls here, since we are doing
    // some operations that leave the worker queue in an invalid state until
    // we are completely done (it would be bad if free() ends up calling a
    // queued pthread_create which looks at the global data structures we are
    // modifying). To achieve that, defer the free() until the very end, when
    // we are all done.
    var pthread_ptr = worker.pthread_ptr;
    delete PThread.pthreads[pthread_ptr];
    // Note: worker is intentionally not terminated so the pool can
    // dynamically grow.
    PThread.unusedWorkers.push(worker);
    // Not a running Worker anymore
    // Detach the worker from the pthread object, and return it to the
    // worker pool as an unused worker.
    worker.pthread_ptr = 0;
    // Clear any pending waitAsync waiter armed on this thread's struct
    // BEFORE freeing the memory so that memory recycled by malloc in another
    // thread will not have a window where a stale async waiter is still active.
    PThread.clearMailboxAwait(pthread_ptr);
    // Finally, free the underlying (and now-unused) pthread structure in
    // linear memory.
    __emscripten_thread_free_data(pthread_ptr);
  },
  threadInitTLS() {
    // Call thread init functions (these are the _emscripten_tls_init for each
    // module loaded.
    PThread.tlsInitFunctions.forEach(f => f());
  },
  loadWasmModuleToWorker: worker => new Promise(onFinishedLoading => {
    worker.onmessage = ({data: d}) => {
      var cmd = d.cmd;
      // If this message is intended to a recipient that is not the main
      // thread, forward it to the target thread. This is currently only
      // used by `CMD_CHECK_MAILBOX`.
      if (d.targetThread && d.targetThread != _pthread_self()) {
        var targetWorker = PThread.pthreads[d.targetThread];
        targetWorker?.postMessage(d);
        return;
      }
      if (d === "setimmediate" || d === "_si") {
        // Worker wants to postMessage() to itself to implement setImmediate()
        // emulation.
        worker.postMessage(d);
        return;
      }
      switch (cmd) {
       case CMD_CHECK_MAILBOX:
        checkMailbox();
        break;

       case CMD_SPAWN_THREAD:
        spawnThread(d);
        break;

       case CMD_CLEANUP_THREAD:
        // cleanupThread needs to be run via callUserCallback since it calls
        // back into user code to free thread data. Without this it's possible
        // the unwind or ExitStatus exception could escape here.
        callUserCallback(() => cleanupThread(d.thread));
        break;

       case CMD_LOADED:
        if (ENVIRONMENT_IS_NODE && !worker.strongref) {
          // Once worker is loaded & idle, mark it as weakly referenced,
          // so that mere existence of a Worker in the pool does not prevent
          // Node.js from exiting the app.
          worker.unref();
        }
        onFinishedLoading(worker);
        break;

       case CMD_UNCAUGHT_EXN:
        // Message handler for Node.js specific out-of-order behavior:
        // https://github.com/nodejs/node/issues/59617
        // A pthread sent an uncaught exception event. Re-raise it on the main thread.
        worker.onerror(d.error);
        break;

       case CMD_CALL_HANDLER:
        Module[d.handler](...d.args);
        break;

       default:
        // The received message looks like something that should be handled by this message
        // handler, (since there is a e.data.cmd field present), but is not one of the
        // recognized commands:
        if (cmd) err(`worker sent an unknown command ${cmd}`);
      }
    };
    worker.onerror = e => {
      var message = "worker sent an error!";
      err(`${message} ${e.filename}:${e.lineno}: ${e.message}`);
      throw e;
    };
    if (ENVIRONMENT_IS_NODE) {
      worker.on("message", data => worker.onmessage({
        data
      }));
      worker.on("error", e => worker.onerror(e));
    }
    // When running on a pthread, none of the incoming parameters on the module
    // object are present. Proxy known handlers back to the main thread if specified.
    var handlers = [];
    var knownHandlers = [ "onExit", "onAbort", "print", "printErr" ];
    for (var handler of knownHandlers) {
      if (Module.propertyIsEnumerable(handler)) {
        handlers.push(handler);
      }
    }
    // Ask the new worker to load up the Emscripten-compiled page. This is a heavy operation.
    worker.postMessage({
      cmd: CMD_LOAD,
      handlers,
      wasmMemory,
      wasmModule
    });
  }),
  async loadWasmModuleToAllWorkers() {
    // Instantiation is synchronous in pthreads.
    if (ENVIRONMENT_IS_PTHREAD) {
      return;
    }
    let pthreadPoolReady = Promise.all(PThread.unusedWorkers.map(PThread.loadWasmModuleToWorker));
    return pthreadPoolReady;
  },
  allocateUnusedWorker() {
    var worker;
    var pthreadMainJs = _scriptName;
    worker = new Worker(pthreadMainJs, {
      // This is the way that we signal to the node worker that it is hosting
      // a pthread.
      "workerData": "em-pthread",
      // This is the way that we signal to the Web Worker that it is hosting
      // a pthread.
      "name": "em-pthread"
    });
    PThread.unusedWorkers.push(worker);
    return worker;
  },
  getNewWorker() {
    if (PThread.unusedWorkers.length == 0) {
      // PTHREAD_POOL_SIZE_STRICT should show a warning and, if set to level `2`, return from the function.
      var newWorker = PThread.allocateUnusedWorker();
      PThread.loadWasmModuleToWorker(newWorker);
    }
    return PThread.unusedWorkers.pop();
  }
};

var onPostRuns = [];

var addOnPostRun = cb => onPostRuns.push(cb);

/** @type {!Uint32Array} */ var HEAPU32;

function establishStackSpace(pthread_ptr) {
  var stackHigh = (growMemViews(), HEAPU32)[(((pthread_ptr) + (48)) >> 2)];
  var stackSize = (growMemViews(), HEAPU32)[(((pthread_ptr) + (52)) >> 2)];
  var stackLow = stackHigh - stackSize;
  // Set stack limits used by `emscripten/stack.h` function.  These limits are
  // cached in wasm-side globals to make checks as fast as possible.
  _emscripten_stack_set_limits(stackHigh, stackLow);
  // Call inside wasm module to set up the stack frame for this pthread in wasm module scope
  stackRestore(stackHigh);
}

var wasmTableMirror = [];

var getWasmTableEntry = funcPtr => {
  var func = wasmTableMirror[funcPtr];
  if (!func) {
    /** @suppress {checkTypes} */ wasmTableMirror[funcPtr] = func = wasmTable.get(funcPtr);
  }
  return func;
};

var invokeEntryPoint = (ptr, arg) => {
  // An old thread on this worker may have been canceled without returning the
  // `runtimeKeepaliveCounter` to zero. Reset it now so the new thread won't
  // be affected.
  runtimeKeepaliveCounter = 0;
  // Same for noExitRuntime.  The default for pthreads should always be false
  // otherwise pthreads would never complete and attempts to pthread_join to
  // them would block forever.
  // pthreads can still choose to set `noExitRuntime` explicitly, or
  // call emscripten_unwind_to_js_event_loop to extend their lifetime beyond
  // their main function.  See comment in src/runtime_pthread.js for more.
  noExitRuntime = 0;
  // pthread entry points are always of signature 'void *ThreadMain(void *arg)'
  // Native codebases sometimes spawn threads with other thread entry point
  // signatures, such as void ThreadMain(void *arg), void *ThreadMain(), or
  // void ThreadMain().  That is not acceptable per C/C++ specification, but
  // x86 compiler ABI extensions enable that to work. If you find the
  // following line to crash, either change the signature to "proper" void
  // *ThreadMain(void *arg) form, or try linking with the Emscripten linker
  // flag -sEMULATE_FUNCTION_POINTER_CASTS to add in emulation for this x86
  // ABI extension.
  var result = getWasmTableEntry(ptr)(arg);
  function finish(result) {
    // In MINIMAL_RUNTIME the noExitRuntime concept does not apply to
    // pthreads. To exit a pthread with live runtime, use the function
    // emscripten_unwind_to_js_event_loop() in the pthread body.
    if (keepRuntimeAlive()) {
      EXITSTATUS = result;
      return;
    }
    __emscripten_thread_exit(result);
  }
  finish(result);
};

var noExitRuntime = true;

var registerTLSInit = tlsInitFunc => PThread.tlsInitFunctions.push(tlsInitFunc);

const AUDIO_F32 = 33056;

const AUDIO_S16LSB = 32784;

const AUDIO_U8 = 8;

const SDL_FULLSCREEN = 8388608;

function getFullscreenElement() {
  return document.fullscreenElement ?? document.webkitFullscreenElement;
}

var preloadPlugins = [];

var runtimeKeepalivePop = () => {
  runtimeKeepaliveCounter -= 1;
};

var runtimeKeepalivePush = () => {
  runtimeKeepaliveCounter += 1;
};

/** @param {number=} timeout */ var safeSetTimeout = (func, timeout) => {
  runtimeKeepalivePush();
  var id = safeSetTimeout.nextId++;
  safeSetTimeout.pending.set(id, setTimeout(() => {
    safeSetTimeout.pending.delete(id);
    runtimeKeepalivePop();
    callUserCallback(func);
  }, timeout));
  return id;
};

var Browser = {
  useWebGL: false,
  isFullscreen: false,
  pointerLock: false,
  moduleContextCreatedCallbacks: [],
  preloadedImages: {},
  preloadedAudios: {},
  getCanvas: () => Module["canvas"],
  init() {
    if (Browser.initted) return;
    Browser.initted = true;
    // Support for plugins that can process preloaded files. You can add more of these to
    // your app by creating and appending to preloadPlugins.
    // Each plugin is asked if it can handle a file based on the file's name. If it can,
    // it is given the file's raw data. When it is done, it calls a callback with the file's
    // (possibly modified) data. For example, a plugin might decompress a file, or it
    // might create some side data structure for use later (like an Image element, etc.).
    var imagePlugin = {};
    imagePlugin["canHandle"] = name => !Module["noImageDecoding"] && /\.(jpg|jpeg|png|bmp|webp)$/i.test(name);
    imagePlugin["handle"] = async (byteArray, name) => {
      var b = new Blob([ byteArray ], {
        type: Browser.getMimetype(name)
      });
      if (b.size !== byteArray.length) {
        // Safari bug #118630
        // Safari's Blob can only take an ArrayBuffer
        b = new Blob([ (new Uint8Array(byteArray)).buffer ], {
          type: Browser.getMimetype(name)
        });
      }
      var url = URL.createObjectURL(b);
      return new Promise((resolve, reject) => {
        var img = new Image;
        img.onload = () => {
          var canvas = /** @type {!HTMLCanvasElement} */ (document.createElement("canvas"));
          canvas.width = img.width;
          canvas.height = img.height;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          Browser.preloadedImages[name] = canvas;
          URL.revokeObjectURL(url);
          resolve(byteArray);
        };
        img.onerror = event => {
          err(`Image ${url} could not be decoded`);
          reject();
        };
        img.src = url;
      });
    };
    preloadPlugins.push(imagePlugin);
    var audioPlugin = {};
    audioPlugin["canHandle"] = name => !Module["noAudioDecoding"] && name.slice(-4) in {
      ".ogg": 1,
      ".wav": 1,
      ".mp3": 1
    };
    audioPlugin["handle"] = async (byteArray, name) => new Promise((resolve, reject) => {
      var done = false;
      function finish(audio) {
        if (done) return;
        done = true;
        Browser.preloadedAudios[name] = audio;
        resolve(byteArray);
      }
      var b = new Blob([ byteArray ], {
        type: Browser.getMimetype(name)
      });
      var url = URL.createObjectURL(b);
      // XXX we never revoke this!
      var audio = new Audio;
      audio.addEventListener("canplaythrough", () => finish(audio));
      // use addEventListener due to chromium bug 124926
      audio.onerror = event => {
        if (done) return;
        err(`warning: browser could not fully decode audio ${name}, trying slower base64 approach`);
        function encode64(data) {
          var BASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
          const PAD = "=";
          var ret = "";
          var leftchar = 0;
          var leftbits = 0;
          for (var byte of data) {
            leftchar = (leftchar << 8) | byte;
            leftbits += 8;
            while (leftbits >= 6) {
              var curr = (leftchar >> (leftbits - 6)) & 63;
              leftbits -= 6;
              ret += BASE[curr];
            }
          }
          if (leftbits == 2) {
            ret += BASE[(leftchar & 3) << 4];
            ret += PAD + PAD;
          } else if (leftbits == 4) {
            ret += BASE[(leftchar & 15) << 2];
            ret += PAD;
          }
          return ret;
        }
        audio.src = "data:audio/x-" + name.slice(-3) + ";base64," + encode64(byteArray);
        finish(audio);
      };
      audio.src = url;
      // workaround for chrome bug 124926 - we do not always get oncanplaythrough or onerror
      safeSetTimeout(() => {
        finish(audio);
      }, 1e4);
    });
    preloadPlugins.push(audioPlugin);
    // Canvas event setup
    function pointerLockChange() {
      var canvas = Browser.getCanvas();
      Browser.pointerLock = document.pointerLockElement === canvas;
    }
    var canvas = Browser.getCanvas();
    if (canvas) {
      // forced aspect ratio can be enabled by defining 'forcedAspectRatio' on Module
      // Module['forcedAspectRatio'] = 4 / 3;
      document.addEventListener("pointerlockchange", pointerLockChange);
      if (Module["elementPointerLock"]) {
        canvas.addEventListener("click", ev => {
          if (!Browser.pointerLock && Browser.getCanvas().requestPointerLock) {
            Browser.getCanvas().requestPointerLock();
            ev.preventDefault();
          }
        });
      }
    }
  },
  createContext(/** @type {HTMLCanvasElement} */ canvas, useWebGL, setInModule, webGLContextAttributes) {
    if (useWebGL && Module["ctx"] && canvas == Browser.getCanvas()) return Module["ctx"];
    // no need to recreate GL context if it's already been created for this canvas.
    var ctx;
    var contextHandle;
    if (useWebGL) {
      // For GLES2/desktop GL compatibility, adjust a few defaults to be different to WebGL defaults, so that they align better with the desktop defaults.
      var contextAttributes = {
        antialias: false,
        alpha: false,
        majorVersion: 1
      };
      if (webGLContextAttributes) {
        for (var attribute in webGLContextAttributes) {
          contextAttributes[attribute] = webGLContextAttributes[attribute];
        }
      }
      // This check of existence of GL is here to satisfy Closure compiler, which yells if variable GL is referenced below but GL object is not
      // actually compiled in because application is not doing any GL operations. TODO: Ideally if GL is not being used, this function
      // Browser.createContext() should not even be emitted.
      if (typeof GL !== "undefined") {
        contextHandle = GL.createContext(canvas, contextAttributes);
        if (contextHandle) {
          ctx = GL.getContext(contextHandle).GLctx;
        }
      }
    } else {
      ctx = canvas.getContext("2d");
    }
    if (!ctx) return null;
    if (setInModule) {
      Module["ctx"] = ctx;
      if (useWebGL) GL.makeContextCurrent(contextHandle);
      Browser.useWebGL = useWebGL;
      Browser.moduleContextCreatedCallbacks.forEach(callback => callback());
      Browser.init();
    }
    return ctx;
  },
  fullscreenHandlersInstalled: false,
  lockPointer: undefined,
  resizeCanvas: undefined,
  requestFullscreen(lockPointer, resizeCanvas) {
    Browser.lockPointer = lockPointer;
    Browser.resizeCanvas = resizeCanvas;
    if (typeof Browser.lockPointer === "undefined") Browser.lockPointer = true;
    if (typeof Browser.resizeCanvas === "undefined") Browser.resizeCanvas = false;
    var canvas = Browser.getCanvas();
    function fullscreenChange() {
      Browser.isFullscreen = false;
      var canvasContainer = canvas.parentNode;
      if (getFullscreenElement() === canvasContainer) {
        canvas.exitFullscreen = Browser.exitFullscreen;
        if (Browser.lockPointer) canvas.requestPointerLock?.();
        Browser.isFullscreen = true;
        if (Browser.resizeCanvas) {
          Browser.setFullscreenCanvasSize();
        } else {
          Browser.updateCanvasDimensions(canvas);
        }
      } else {
        // remove the full screen specific parent of the canvas again to restore the HTML structure from before going full screen
        canvasContainer.parentNode.insertBefore(canvas, canvasContainer);
        canvasContainer.parentNode.removeChild(canvasContainer);
        if (Browser.resizeCanvas) {
          Browser.setWindowedCanvasSize();
        } else {
          Browser.updateCanvasDimensions(canvas);
        }
      }
    }
    if (!Browser.fullscreenHandlersInstalled) {
      Browser.fullscreenHandlersInstalled = true;
      document.addEventListener("fullscreenchange", fullscreenChange);
      document.addEventListener("webkitfullscreenchange", fullscreenChange);
    }
    // create a new parent to ensure the canvas has no siblings. this allows browsers to optimize full screen performance when its parent is the full screen root
    var canvasContainer = document.createElement("div");
    canvas.parentNode.insertBefore(canvasContainer, canvas);
    canvasContainer.appendChild(canvas);
    // use parent of canvas as full screen root to allow aspect ratio correction (Firefox stretches the root to screen size)
    // Safari didn't support Element.requestFullscreen until 16.4
    // See: https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen
    /** @suppress {checkTypes} */ canvasContainer.requestFullscreen ??= (canvasContainer["webkitRequestFullscreen"] ? () => canvasContainer["webkitRequestFullscreen"](Element.ALLOW_KEYBOARD_INPUT) : null) ?? (canvasContainer["webkitRequestFullScreen"] ? () => canvasContainer["webkitRequestFullScreen"](Element.ALLOW_KEYBOARD_INPUT) : null);
    canvasContainer.requestFullscreen();
  },
  exitFullscreen() {
    // This is workaround for chrome. Trying to exit from fullscreen
    // not in fullscreen state will cause 'TypeError: Document not active'
    // in chrome. See https://github.com/emscripten-core/emscripten/pull/8236
    if (!Browser.isFullscreen) {
      return false;
    }
    var CFS = document.exitFullscreen ?? document["webkitCancelFullScreen"];
    CFS.call(document);
    return true;
  },
  getMimetype(name) {
    return {
      "jpg": "image/jpeg",
      "jpeg": "image/jpeg",
      "png": "image/png",
      "bmp": "image/bmp",
      "ogg": "audio/ogg",
      "wav": "audio/wav",
      "mp3": "audio/mpeg"
    }[name.slice(name.lastIndexOf(".") + 1)];
  },
  getMouseWheelDelta(event) {
    var delta = 0;
    switch (event.type) {
     case "DOMMouseScroll":
      // 3 lines make up a step
      delta = event.detail / 3;
      break;

     case "mousewheel":
      // 120 units make up a step
      delta = event.wheelDelta / 120;
      break;

     case "wheel":
      delta = event.deltaY;
      switch (event.deltaMode) {
       case 0:
        // DOM_DELTA_PIXEL: 100 pixels make up a step
        delta /= 100;
        break;

       case 1:
        // DOM_DELTA_LINE: 3 lines make up a step
        delta /= 3;
        break;

       case 2:
        // DOM_DELTA_PAGE: A page makes up 80 steps
        delta *= 80;
        break;

       default:
        abort("unrecognized mouse wheel delta mode: " + event.deltaMode);
      }
      break;

     default:
      abort("unrecognized mouse wheel event: " + event.type);
    }
    return delta;
  },
  mouseX: 0,
  mouseY: 0,
  mouseMovementX: 0,
  mouseMovementY: 0,
  touches: {},
  lastTouches: {},
  calculateMouseCoords(pageX, pageY) {
    // Calculate the movement based on the changes
    // in the coordinates.
    var canvas = Browser.getCanvas();
    var rect = canvas.getBoundingClientRect();
    var adjustedX = pageX - (window.scrollX + rect.left);
    var adjustedY = pageY - (window.scrollY + rect.top);
    // the canvas might be CSS-scaled compared to its backbuffer;
    // SDL-using content will want mouse coordinates in terms
    // of backbuffer units.
    adjustedX = adjustedX * (canvas.width / rect.width);
    adjustedY = adjustedY * (canvas.height / rect.height);
    return {
      x: adjustedX,
      y: adjustedY
    };
  },
  setMouseCoords(pageX, pageY) {
    const {x, y} = Browser.calculateMouseCoords(pageX, pageY);
    Browser.mouseMovementX = x - Browser.mouseX;
    Browser.mouseMovementY = y - Browser.mouseY;
    Browser.mouseX = x;
    Browser.mouseY = y;
  },
  calculateMouseEvent(event) {
    // event should be mousemove, mousedown or mouseup
    if (Browser.pointerLock) {
      // When the pointer is locked, calculate the coordinates
      // based on the movement of the mouse.
      Browser.mouseMovementX = event.movementX;
      Browser.mouseMovementY = event.movementY;
      // add the mouse delta to the current absolute mouse position
      Browser.mouseX += Browser.mouseMovementX;
      Browser.mouseY += Browser.mouseMovementY;
    } else {
      if (event.type === "touchstart" || event.type === "touchend" || event.type === "touchmove") {
        var touch = event.touch;
        if (touch === undefined) {
          return;
        }
        var coords = Browser.calculateMouseCoords(touch.pageX, touch.pageY);
        if (event.type === "touchstart") {
          Browser.lastTouches[touch.identifier] = coords;
          Browser.touches[touch.identifier] = coords;
        } else if (event.type === "touchend" || event.type === "touchmove") {
          var last = Browser.touches[touch.identifier];
          last ||= coords;
          Browser.lastTouches[touch.identifier] = last;
          Browser.touches[touch.identifier] = coords;
        }
        return;
      }
      Browser.setMouseCoords(event.pageX, event.pageY);
    }
  },
  resizeListeners: [],
  updateResizeListeners() {
    var canvas = Browser.getCanvas();
    Browser.resizeListeners.forEach(listener => listener(canvas.width, canvas.height));
  },
  setCanvasSize(width, height, noUpdates = undefined) {
    var canvas = Browser.getCanvas();
    Browser.updateCanvasDimensions(canvas, width, height);
    if (!noUpdates) Browser.updateResizeListeners();
  },
  setFullscreenCanvasSize() {
    // check if SDL is available
    if (typeof SDL !== "undefined") {
      var flags = (growMemViews(), HEAPU32)[((SDL.screen) >> 2)];
      flags = flags | SDL_FULLSCREEN;
      (growMemViews(), HEAP32)[((SDL.screen) >> 2)] = flags;
    }
    Browser.updateCanvasDimensions(Browser.getCanvas());
    Browser.updateResizeListeners();
  },
  setWindowedCanvasSize() {
    // check if SDL is available
    if (typeof SDL !== "undefined") {
      var flags = (growMemViews(), HEAPU32)[((SDL.screen) >> 2)];
      flags = flags & ~SDL_FULLSCREEN;
      (growMemViews(), HEAP32)[((SDL.screen) >> 2)] = flags;
    }
    Browser.updateCanvasDimensions(Browser.getCanvas());
    Browser.updateResizeListeners();
  },
  updateCanvasDimensions(canvas, wNative = undefined, hNative = undefined) {
    if (wNative && hNative) {
      canvas.widthNative = wNative;
      canvas.heightNative = hNative;
    } else {
      wNative = canvas.widthNative;
      hNative = canvas.heightNative;
    }
    var w = wNative;
    var h = hNative;
    if ((getFullscreenElement() === canvas.parentNode) && (typeof screen !== "undefined")) {
      var factor = Math.min(screen.width / w, screen.height / h);
      w = Math.round(w * factor);
      h = Math.round(h * factor);
    }
    if (Browser.resizeCanvas) {
      if (canvas.width != w) canvas.width = w;
      if (canvas.height != h) canvas.height = h;
      if (typeof canvas.style !== "undefined") {
        canvas.style.removeProperty("width");
        canvas.style.removeProperty("height");
      }
    } else {
      if (canvas.width != wNative) canvas.width = wNative;
      if (canvas.height != hNative) canvas.height = hNative;
      if (typeof canvas.style !== "undefined") {
        if (w != wNative || h != hNative) {
          canvas.style.setProperty("width", w + "px", "important");
          canvas.style.setProperty("height", h + "px", "important");
        } else {
          canvas.style.removeProperty("width");
          canvas.style.removeProperty("height");
        }
      }
    }
  }
};

/** @type {!Int16Array} */ var HEAP16;

/** @type {!Float32Array} */ var HEAPF32;

/** @type {!Uint8Array} */ var HEAPU8;

const KMOD_LALT = 256;

const KMOD_LCTRL = 64;

const KMOD_LSHIFT = 1;

const KMOD_RALT = 512;

const KMOD_RCTRL = 128;

const KMOD_RSHIFT = 2;

const MIX_MAX_VOLUME = 128;

const EM_TIMING_RAF = 1;

const EM_TIMING_SETTIMEOUT = 0;

var timeOrigin = performance.timeOrigin;

var _emscripten_get_now = () => timeOrigin + performance.now();

var _emscripten_set_main_loop_timing = (mode, value) => {
  MainLoop.timingMode = mode;
  MainLoop.timingValue = value;
  if (!MainLoop.func) {
    return 1;
  }
  // If there is no existing scheduler then we are transitioning from
  // inactive to active and we add to runtime keepalive counter.
  if (!MainLoop.scheduler) {
    runtimeKeepalivePush();
  }
  if (mode == EM_TIMING_SETTIMEOUT) {
    if (!MainLoop.scheduler) {
      MainLoop.tickStartTime = _emscripten_get_now();
    }
    MainLoop.scheduler = function MainLoop_scheduler_setTimeout() {
      // Node.js warns if a negative timeout would be passed.
      var timeUntilNextTick = Math.max(0, MainLoop.tickStartTime + value - _emscripten_get_now()) | 0;
      setTimeout(MainLoop.runner, timeUntilNextTick);
    };
  } else if (mode == EM_TIMING_RAF) {
    MainLoop.scheduler = function MainLoop_scheduler_rAF() {
      MainLoop.requestAnimationFrame(MainLoop.runner);
    };
  } else {
    if (!MainLoop.setImmediate) {
      if (globalThis.scheduler) {
        // Some modern browsers implement scheduler.postTask, but not all.
        MainLoop.setImmediate = scheduler.postTask.bind(scheduler);
      } else if (globalThis.setImmediate) {
        MainLoop.setImmediate = setImmediate;
      } else {
        // Emulate setImmediate. (note: not a complete polyfill, we don't emulate clearImmediate() to keep code size to minimum, since not needed)
        var setImmediates = [];
        var emscriptenMainLoopMessageId = "setimmediate";
        /** @param {Event} event */ var MainLoop_setImmediate_messageHandler = event => {
          if (event.data === emscriptenMainLoopMessageId) {
            event.stopPropagation();
            setImmediates.shift()();
          }
        };
        addEventListener("message", MainLoop_setImmediate_messageHandler, true);
        MainLoop.setImmediate = /** @type{function(function(): ?, ...?): number} */ (func => {
          setImmediates.push(func);
          if (ENVIRONMENT_IS_WORKER) {
            // The postMessge API in a Worker, sends message to the main
            // thread and does not support the `targetOrigin` (*) argument.
            postMessage(emscriptenMainLoopMessageId);
          } else {
            postMessage(emscriptenMainLoopMessageId, "*");
          }
        });
      }
    }
    MainLoop.scheduler = function MainLoop_scheduler_setImmediate() {
      MainLoop.setImmediate(MainLoop.runner);
    };
  }
  return 0;
};

/**
   * @param {number=} arg
   * @param {boolean=} noSetTiming
   */ var setMainLoop = (iterFunc, fps, simulateInfiniteLoop, arg, noSetTiming) => {
  MainLoop.func = iterFunc;
  MainLoop.arg = arg;
  var thisMainLoopId = MainLoop.currentlyRunningMainloop;
  // We create the loop runner here but it is not actually running until
  // _emscripten_set_main_loop_timing is called (which might happen at a
  // later time).
  MainLoop.runner = () => {
    MainLoop.tick(thisMainLoopId);
  };
  if (!noSetTiming) {
    if (fps > 0) {
      _emscripten_set_main_loop_timing(EM_TIMING_SETTIMEOUT, 1e3 / fps);
    } else {
      // Do rAF by rendering each frame (no decimating)
      _emscripten_set_main_loop_timing(EM_TIMING_RAF, 1);
    }
    MainLoop.scheduler();
  }
  if (simulateInfiniteLoop) {
    throw "unwind";
  }
};

var MainLoop = {
  func: null,
  scheduler: null,
  currentlyRunningMainloop: 0,
  arg: 0,
  timingMode: 0,
  timingValue: 0,
  currentFrameNumber: 0,
  queue: [],
  preMainLoop: [],
  postMainLoop: [],
  pause() {
    if (MainLoop.scheduler) {
      MainLoop.scheduler = null;
      // Incrementing this signals the previous main loop that it's now become old, and it must return.
      MainLoop.currentlyRunningMainloop++;
      runtimeKeepalivePop();
    }
  },
  resume() {
    MainLoop.currentlyRunningMainloop++;
    const {timingMode, timingValue, func, arg} = MainLoop;
    MainLoop.func = null;
    // do not set timing and call scheduler, we will do it on the next lines
    setMainLoop(func, 0, false, arg, true);
    _emscripten_set_main_loop_timing(timingMode, timingValue);
    MainLoop.scheduler();
  },
  updateStatus() {
    if (Module["setStatus"]) {
      var message = Module["statusMessage"] || "Please wait...";
      var remaining = MainLoop.remainingBlockers ?? 0;
      var expected = MainLoop.expectedBlockers ?? 0;
      if (remaining) {
        if (remaining < expected) {
          Module["setStatus"](`${message} (${expected - remaining}/${expected})`);
        } else {
          Module["setStatus"](message);
        }
      } else {
        Module["setStatus"]("");
      }
    }
  },
  init() {},
  runIter(func) {
    if (ABORT) return;
    for (var pre of MainLoop.preMainLoop) {
      if (pre() === false) {
        return;
      }
    }
    callUserCallback(func);
    for (var post of MainLoop.postMainLoop) {
      post();
    }
  },
  nextRAF: 0,
  fakeRequestAnimationFrame(func) {
    // try to keep 60fps between calls to here
    var now = Date.now();
    if (!MainLoop.nextRAF) {
      MainLoop.nextRAF = now + 1e3 / 60;
    } else {
      while (now + 2 >= MainLoop.nextRAF) {
        // fudge a little, to avoid timer jitter causing us to do lots of delay:0
        MainLoop.nextRAF += 1e3 / 60;
      }
    }
    var delay = Math.max(MainLoop.nextRAF - now, 0);
    setTimeout(func, delay);
  },
  requestAnimationFrame(func) {
    if (globalThis.requestAnimationFrame) {
      requestAnimationFrame(func);
    } else {
      MainLoop.fakeRequestAnimationFrame(func);
    }
  },
  checkIsRunning(mainLoopId) {
    if (mainLoopId < MainLoop.currentlyRunningMainloop) {
      maybeExit();
      return false;
    }
    return true;
  },
  tick(mainLoopId) {
    if (ABORT) return;
    if (MainLoop.queue.length > 0) {
      var start = Date.now();
      var blocker = MainLoop.queue.shift();
      blocker.func(blocker.arg);
      if (MainLoop.remainingBlockers) {
        var remaining = MainLoop.remainingBlockers;
        var next = remaining % 1 == 0 ? remaining - 1 : Math.floor(remaining);
        if (blocker.counted) {
          MainLoop.remainingBlockers = next;
        } else {
          // not counted, but move the progress along a tiny bit
          next = next + .5;
          // do not steal all the next one's progress
          MainLoop.remainingBlockers = (8 * remaining + next) / 9;
        }
      }
      MainLoop.updateStatus();
      // catches pause/resume main loop from blocker execution
      if (!MainLoop.checkIsRunning(mainLoopId)) return;
      setTimeout(MainLoop.runner, 0);
      return;
    }
    // catch pauses from non-main loop sources
    if (!MainLoop.checkIsRunning(mainLoopId)) return;
    // Implement very basic swap interval control
    MainLoop.currentFrameNumber = MainLoop.currentFrameNumber + 1 | 0;
    if (MainLoop.timingMode == EM_TIMING_RAF && MainLoop.timingValue > 1 && MainLoop.currentFrameNumber % MainLoop.timingValue != 0) {
      // Not the scheduled time to render this frame - skip.
      MainLoop.scheduler();
      return;
    } else if (MainLoop.timingMode == EM_TIMING_SETTIMEOUT) {
      MainLoop.tickStartTime = _emscripten_get_now();
    }
    MainLoop.runIter(MainLoop.func);
    // catch pauses from the main loop itself
    if (!MainLoop.checkIsRunning(mainLoopId)) return;
    MainLoop.scheduler();
  }
};

const SDLK_LALT = 1250;

const SDLK_LCTRL = 1248;

const SDLK_LGUI = 1251;

const SDLK_LSHIFT = 1249;

const SDLK_RALT = 1254;

const SDLK_RCTRL = 1252;

const SDLK_RSHIFT = 1253;

const SDLK_SCANCODE_MASK = 1024;

const SDL_ALPHA_OPAQUE = 255;

const SDL_BUTTON_WHEELDOWN = 5;

const SDL_BUTTON_WHEELUP = 4;

const SDL_GL_ALPHA_SIZE = 3;

const SDL_GL_DEPTH_SIZE = 6;

const SDL_GL_MULTISAMPLEBUFFERS = 13;

const SDL_GL_MULTISAMPLESAMPLES = 14;

const SDL_GL_STENCIL_SIZE = 7;

const SDL_HWPALETTE = 2097152;

const SDL_HWSURFACE = 134217729;

const SDL_INIT_JOYSTICK = 512;

const SDL_OPENGL = 67108864;

const SDL_PIXELFORMAT_RGBA8888 = -2042224636;

const SDL_PRESSED = 1;

const SDL_RELEASED = 0;

const SDL_TOUCH_MOUSEID = -1;

const SDL_WINDOWEVENT_FOCUS_GAINED = 12;

const SDL_WINDOWEVENT_FOCUS_LOST = 13;

const SDL_WINDOWEVENT_HIDDEN = 2;

const SDL_WINDOWEVENT_SHOWN = 1;

var stringToUTF8Array = (str, heap, outIdx, maxBytesToWrite) => {
  // Parameter maxBytesToWrite is not optional. Negative values, 0, null,
  // undefined and false each don't write out any bytes.
  if (!(maxBytesToWrite > 0)) return 0;
  var startIdx = outIdx;
  var endIdx = outIdx + maxBytesToWrite - 1;
  // -1 for string null terminator.
  for (var i = 0; i < str.length; ++i) {
    // For UTF8 byte structure, see http://en.wikipedia.org/wiki/UTF-8#Description
    // and https://www.ietf.org/rfc/rfc2279.txt
    // and https://tools.ietf.org/html/rfc3629
    var u = str.codePointAt(i);
    if (u <= 127) {
      if (outIdx >= endIdx) break;
      heap[outIdx++] = u;
    } else if (u <= 2047) {
      if (outIdx + 1 >= endIdx) break;
      heap[outIdx++] = 192 | (u >> 6);
      heap[outIdx++] = 128 | (u & 63);
    } else if (u <= 65535) {
      if (outIdx + 2 >= endIdx) break;
      heap[outIdx++] = 224 | (u >> 12);
      heap[outIdx++] = 128 | ((u >> 6) & 63);
      heap[outIdx++] = 128 | (u & 63);
    } else {
      if (outIdx + 3 >= endIdx) break;
      heap[outIdx++] = 240 | (u >> 18);
      heap[outIdx++] = 128 | ((u >> 12) & 63);
      heap[outIdx++] = 128 | ((u >> 6) & 63);
      heap[outIdx++] = 128 | (u & 63);
      // Gotcha: if codePoint is over 0xFFFF, it is represented as a surrogate pair in UTF-16.
      // We need to manually skip over the second code unit for correct iteration.
      i++;
    }
  }
  // Null-terminate the pointer to the buffer.
  heap[outIdx] = 0;
  return outIdx - startIdx;
};

var stringToUTF8 = (str, outPtr, maxBytesToWrite) => stringToUTF8Array(str, (growMemViews(), 
HEAPU8), outPtr, maxBytesToWrite);

var warnOnce = text => {
  warnOnce.shown ||= {};
  if (!warnOnce.shown[text]) {
    warnOnce.shown[text] = 1;
    if (ENVIRONMENT_IS_NODE) text = "warning: " + text;
    err(text);
  }
};

function _SDL_GetTicks() {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(3, 0, 1);
  return (Date.now() - SDL.startTime) | 0;
}

function _SDL_LockSurface(surf) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(4, 0, 1, surf);
  var surfData = SDL.surfaces[surf];
  surfData.locked++;
  if (surfData.locked > 1) return 0;
  if (!surfData.buffer) {
    surfData.buffer = _malloc(surfData.width * surfData.height * 4);
    (growMemViews(), HEAPU32)[(((surf) + (20)) >> 2)] = surfData.buffer;
  }
  // Mark in C/C++-accessible SDL structure
  // SDL_Surface has the following fields: Uint32 flags, SDL_PixelFormat *format; int w, h; Uint16 pitch; void *pixels; ...
  // So we have fields all of the same size, and 5 of them before us.
  // TODO: Use macros like in library.js
  (growMemViews(), HEAPU32)[(((surf) + (20)) >> 2)] = surfData.buffer;
  if (surf == SDL.screen && Module.screenIsReadOnly && surfData.image) return 0;
  if (SDL.defaults.discardOnLock) {
    if (!surfData.image) {
      surfData.image = surfData.ctx.createImageData(surfData.width, surfData.height);
    }
    if (!SDL.defaults.opaqueFrontBuffer) return;
  } else {
    surfData.image = surfData.ctx.getImageData(0, 0, surfData.width, surfData.height);
  }
  // Emulate desktop behavior and kill alpha values on the locked surface. (very costly!) Set SDL.defaults.opaqueFrontBuffer = false
  // if you don't want this.
  if (surf == SDL.screen && SDL.defaults.opaqueFrontBuffer) {
    var data = surfData.image.data;
    var num = data.length;
    for (var i = 0; i < num / 4; i++) {
      data[i * 4 + 3] = 255;
    }
  }
  if (SDL.defaults.copyOnLock && !SDL.defaults.discardOnLock) {
    // Copy pixel data to somewhere accessible to 'C/C++'
    if (surfData.isFlagSet(SDL_HWPALETTE)) {
      abort("CopyOnLock is not supported for SDL_LockSurface with SDL_HWPALETTE flag set");
    } else {
      (growMemViews(), HEAPU8).set(surfData.image.data, surfData.buffer);
    }
  }
  return 0;
}

var SDL = {
  defaults: {
    width: 320,
    height: 200,
    copyOnLock: true,
    discardOnLock: false,
    opaqueFrontBuffer: true
  },
  version: null,
  surfaces: {},
  canvasPool: [],
  events: [],
  fonts: [ null ],
  audios: [ null ],
  rwops: [ null ],
  music: {
    audio: null,
    volume: 1
  },
  mixerFrequency: 22050,
  mixerNumChannels: 2,
  channelMinimumNumber: 0,
  GL: false,
  glAttributes: {
    0: 3,
    1: 3,
    2: 2,
    3: 0,
    4: 0,
    5: 1,
    6: 16,
    7: 0,
    8: 0,
    9: 0,
    10: 0,
    11: 0,
    12: 0,
    13: 0,
    14: 0,
    15: 1,
    16: 0,
    17: 0,
    18: 0
  },
  keyboardState: null,
  keyboardMap: new Map,
  canRequestFullscreen: false,
  isRequestingFullscreen: false,
  textInput: false,
  unicode: false,
  ttfContext: null,
  audio: null,
  startTime: null,
  initFlags: 0,
  buttonState: 0,
  modState: 0,
  DOMButtons: [ 0, 0, 0 ],
  DOMEventToSDLEvent: {},
  TOUCH_DEFAULT_ID: 0,
  eventHandler: null,
  eventHandlerContext: null,
  eventHandlerTemp: 0,
  keyCodes: {
    16: 1249,
    17: 1248,
    18: 1250,
    20: 1081,
    33: 1099,
    34: 1102,
    35: 1101,
    36: 1098,
    37: 1104,
    38: 1106,
    39: 1103,
    40: 1105,
    44: 316,
    45: 1097,
    46: 127,
    91: 1251,
    93: 1125,
    96: 1122,
    97: 1113,
    98: 1114,
    99: 1115,
    100: 1116,
    101: 1117,
    102: 1118,
    103: 1119,
    104: 1120,
    105: 1121,
    106: 1109,
    107: 1111,
    109: 1110,
    110: 1123,
    111: 1108,
    112: 1082,
    113: 1083,
    114: 1084,
    115: 1085,
    116: 1086,
    117: 1087,
    118: 1088,
    119: 1089,
    120: 1090,
    121: 1091,
    122: 1092,
    123: 1093,
    124: 1128,
    125: 1129,
    126: 1130,
    127: 1131,
    128: 1132,
    129: 1133,
    130: 1134,
    131: 1135,
    132: 1136,
    133: 1137,
    134: 1138,
    135: 1139,
    144: 1107,
    160: 94,
    161: 33,
    162: 34,
    163: 35,
    164: 36,
    165: 37,
    166: 38,
    167: 95,
    168: 40,
    169: 41,
    170: 42,
    171: 43,
    172: 124,
    173: 45,
    174: 123,
    175: 125,
    176: 126,
    181: 127,
    182: 129,
    183: 128,
    188: 44,
    190: 46,
    191: 47,
    192: 96,
    219: 91,
    220: 92,
    221: 93,
    222: 39,
    224: 1251
  },
  scanCodes: {
    8: 42,
    9: 43,
    13: 40,
    27: 41,
    32: 44,
    35: 204,
    39: 53,
    44: 54,
    46: 55,
    47: 56,
    48: 39,
    49: 30,
    50: 31,
    51: 32,
    52: 33,
    53: 34,
    54: 35,
    55: 36,
    56: 37,
    57: 38,
    58: 203,
    59: 51,
    61: 46,
    91: 47,
    92: 49,
    93: 48,
    96: 52,
    97: 4,
    98: 5,
    99: 6,
    100: 7,
    101: 8,
    102: 9,
    103: 10,
    104: 11,
    105: 12,
    106: 13,
    107: 14,
    108: 15,
    109: 16,
    110: 17,
    111: 18,
    112: 19,
    113: 20,
    114: 21,
    115: 22,
    116: 23,
    117: 24,
    118: 25,
    119: 26,
    120: 27,
    121: 28,
    122: 29,
    127: 76,
    305: 224,
    308: 226,
    316: 70
  },
  loadRect(rect) {
    return {
      x: (growMemViews(), HEAP32)[((rect) >> 2)],
      y: (growMemViews(), HEAP32)[(((rect) + (4)) >> 2)],
      w: (growMemViews(), HEAP32)[(((rect) + (8)) >> 2)],
      h: (growMemViews(), HEAP32)[(((rect) + (12)) >> 2)]
    };
  },
  updateRect(rect, r) {
    (growMemViews(), HEAP32)[((rect) >> 2)] = r.x;
    (growMemViews(), HEAP32)[(((rect) + (4)) >> 2)] = r.y;
    (growMemViews(), HEAP32)[(((rect) + (8)) >> 2)] = r.w;
    (growMemViews(), HEAP32)[(((rect) + (12)) >> 2)] = r.h;
  },
  intersectionOfRects(first, second) {
    var leftX = Math.max(first.x, second.x);
    var leftY = Math.max(first.y, second.y);
    var rightX = Math.min(first.x + first.w, second.x + second.w);
    var rightY = Math.min(first.y + first.h, second.y + second.h);
    return {
      x: leftX,
      y: leftY,
      w: Math.max(leftX, rightX) - leftX,
      h: Math.max(leftY, rightY) - leftY
    };
  },
  checkPixelFormat(fmt) {},
  loadColorToCSSRGB(color) {
    var rgba = (growMemViews(), HEAP32)[((color) >> 2)];
    return "rgb(" + (rgba & 255) + "," + ((rgba >> 8) & 255) + "," + ((rgba >> 16) & 255) + ")";
  },
  translateColorToCSSRGBA: rgba => "rgba(" + (rgba & 255) + "," + (rgba >> 8 & 255) + "," + (rgba >> 16 & 255) + "," + (rgba >>> 24) / 255 + ")",
  translateRGBAToCSSRGBA: (r, g, b, a) => "rgba(" + (r & 255) + "," + (g & 255) + "," + (b & 255) + "," + (a & 255) / 255 + ")",
  makeSurface(width, height, flags, usePageCanvas, source = undefined, rmask = undefined, gmask = undefined, bmask = undefined, amask = undefined) {
    var is_SDL_HWSURFACE = flags & SDL_HWSURFACE;
    var is_SDL_HWPALETTE = flags & SDL_HWPALETTE;
    var is_SDL_OPENGL = flags & SDL_OPENGL;
    var surf = _malloc(60);
    var pixelFormat = _malloc(44);
    // surface with SDL_HWPALETTE flag is 8bpp surface (1 byte)
    var bpp = is_SDL_HWPALETTE ? 1 : 4;
    var buffer = 0;
    // preemptively initialize this for software surfaces,
    // otherwise it will be lazily initialized inside of SDL_LockSurface
    if (!is_SDL_HWSURFACE && !is_SDL_OPENGL) {
      buffer = _malloc(width * height * 4);
    }
    (growMemViews(), HEAP32)[((surf) >> 2)] = flags;
    (growMemViews(), HEAPU32)[(((surf) + (4)) >> 2)] = pixelFormat;
    (growMemViews(), HEAP32)[(((surf) + (8)) >> 2)] = width;
    (growMemViews(), HEAP32)[(((surf) + (12)) >> 2)] = height;
    (growMemViews(), HEAP32)[(((surf) + (16)) >> 2)] = width * bpp;
    // assuming RGBA or indexed for now,
    // since that is what ImageData gives us in browsers
    (growMemViews(), HEAPU32)[(((surf) + (20)) >> 2)] = buffer;
    var canvas = Browser.getCanvas();
    (growMemViews(), HEAP32)[(((surf) + (36)) >> 2)] = 0;
    (growMemViews(), HEAP32)[(((surf) + (40)) >> 2)] = 0;
    (growMemViews(), HEAP32)[(((surf) + (44)) >> 2)] = canvas.width;
    (growMemViews(), HEAP32)[(((surf) + (48)) >> 2)] = canvas.height;
    (growMemViews(), HEAP32)[(((surf) + (56)) >> 2)] = 1;
    (growMemViews(), HEAP32)[((pixelFormat) >> 2)] = SDL_PIXELFORMAT_RGBA8888;
    (growMemViews(), HEAP32)[(((pixelFormat) + (4)) >> 2)] = 0;
    // TODO
    (growMemViews(), HEAP8)[(pixelFormat) + (8)] = bpp * 8;
    (growMemViews(), HEAP8)[(pixelFormat) + (9)] = bpp;
    (growMemViews(), HEAP32)[(((pixelFormat) + (12)) >> 2)] = rmask || 255;
    (growMemViews(), HEAP32)[(((pixelFormat) + (16)) >> 2)] = gmask || 65280;
    (growMemViews(), HEAP32)[(((pixelFormat) + (20)) >> 2)] = bmask || 16711680;
    (growMemViews(), HEAP32)[(((pixelFormat) + (24)) >> 2)] = amask || 4278190080;
    // Decide if we want to use WebGL or not
    SDL.GL = SDL.GL || is_SDL_OPENGL;
    if (!usePageCanvas) {
      if (SDL.canvasPool.length > 0) {
        canvas = SDL.canvasPool.pop();
      } else {
        canvas = document.createElement("canvas");
      }
      canvas.width = width;
      canvas.height = height;
    }
    var webGLContextAttributes = {
      antialias: ((SDL.glAttributes[SDL_GL_MULTISAMPLEBUFFERS] != 0) && (SDL.glAttributes[SDL_GL_MULTISAMPLESAMPLES] > 1)),
      depth: (SDL.glAttributes[SDL_GL_DEPTH_SIZE] > 0),
      stencil: (SDL.glAttributes[SDL_GL_STENCIL_SIZE] > 0),
      alpha: (SDL.glAttributes[SDL_GL_ALPHA_SIZE] > 0)
    };
    var ctx = Browser.createContext(canvas, is_SDL_OPENGL, usePageCanvas, webGLContextAttributes);
    SDL.surfaces[surf] = {
      width,
      height,
      canvas,
      ctx,
      surf,
      buffer,
      pixelFormat,
      alpha: SDL_ALPHA_OPAQUE,
      flags,
      locked: 0,
      usePageCanvas,
      source,
      isFlagSet: flag => flags & flag
    };
    return surf;
  },
  copyIndexedColorData(surfData, rX = undefined, rY = undefined, rW = undefined, rH = undefined) {
    // HWPALETTE works with palette
    // set by SDL_SetColors
    if (!surfData.colors) {
      return;
    }
    var canvas = Browser.getCanvas();
    var fullWidth = canvas.width;
    var fullHeight = canvas.height;
    var startX = rX || 0;
    var startY = rY || 0;
    var endX = (rW || (fullWidth - startX)) + startX;
    var endY = (rH || (fullHeight - startY)) + startY;
    var buffer = surfData.buffer;
    if (!surfData.image.data32) {
      surfData.image.data32 = new Uint32Array(surfData.image.data.buffer);
    }
    var data32 = surfData.image.data32;
    var colors32 = surfData.colors32;
    for (var y = startY; y < endY; ++y) {
      var base = y * fullWidth;
      for (var x = startX; x < endX; ++x) {
        data32[base + x] = colors32[(growMemViews(), HEAPU8)[(buffer) + (base + x)]];
      }
    }
  },
  freeSurface(surf) {
    var refcountPointer = surf + 56;
    var refcount = (growMemViews(), HEAP32)[((refcountPointer) >> 2)];
    if (refcount > 1) {
      (growMemViews(), HEAP32)[((refcountPointer) >> 2)] = refcount - 1;
      return;
    }
    var info = SDL.surfaces[surf];
    if (!info.usePageCanvas && info.canvas) SDL.canvasPool.push(info.canvas);
    _free(info.buffer);
    _free(info.pixelFormat);
    _free(surf);
    SDL.surfaces[surf] = null;
    if (surf === SDL.screen) {
      SDL.screen = null;
    }
  },
  blitSurface(src, srcrect, dst, dstrect, scale) {
    var srcData = SDL.surfaces[src];
    var dstData = SDL.surfaces[dst];
    var sr, dr;
    if (srcrect) {
      sr = SDL.loadRect(srcrect);
    } else {
      sr = {
        x: 0,
        y: 0,
        w: srcData.width,
        h: srcData.height
      };
    }
    if (dstrect) {
      dr = SDL.loadRect(dstrect);
    } else {
      dr = {
        x: 0,
        y: 0,
        w: srcData.width,
        h: srcData.height
      };
    }
    if (dstData.clipRect) {
      var widthScale = (!scale || !sr.w) ? 1 : sr.w / dr.w;
      var heightScale = (!scale || !sr.h) ? 1 : sr.h / dr.h;
      dr = SDL.intersectionOfRects(dstData.clipRect, dr);
      sr.w = dr.w * widthScale;
      sr.h = dr.h * heightScale;
      if (dstrect) {
        SDL.updateRect(dstrect, dr);
      }
    }
    var blitw, blith;
    if (scale) {
      blitw = dr.w;
      blith = dr.h;
    } else {
      blitw = sr.w;
      blith = sr.h;
    }
    if (!sr.w || !sr.h || !blitw || !blith) {
      return 0;
    }
    var oldAlpha = dstData.ctx.globalAlpha;
    dstData.ctx.globalAlpha = srcData.alpha / 255;
    dstData.ctx.drawImage(srcData.canvas, sr.x, sr.y, sr.w, sr.h, dr.x, dr.y, blitw, blith);
    dstData.ctx.globalAlpha = oldAlpha;
    if (dst != SDL.screen) {
      // XXX As in IMG_Load, for compatibility we write out |pixels|
      warnOnce("WARNING: copying canvas data to memory for compatibility");
      _SDL_LockSurface(dst);
      dstData.locked--;
    }
    return 0;
  },
  downFingers: {},
  savedKeydown: null,
  receiveEvent(event) {
    function unpressAllPressedKeys() {
      // Un-press all pressed keys: TODO
      for (var keyCode of SDL.keyboardMap.values()) {
        SDL.events.push({
          type: "keyup",
          keyCode
        });
      }
    }
    switch (event.type) {
     case "touchstart":
     case "touchmove":
      {
        event.preventDefault();
        var touches = [];
        // Clear out any touchstart events that we've already processed
        if (event.type === "touchstart") {
          for (var touch of event.touches) {
            if (SDL.downFingers[touch.identifier] != true) {
              SDL.downFingers[touch.identifier] = true;
              touches.push(touch);
            }
          }
        } else {
          touches = event.touches;
        }
        var firstTouch = touches[0];
        if (firstTouch) {
          if (event.type == "touchstart") {
            SDL.DOMButtons[0] = 1;
          }
          var mouseEventType;
          switch (event.type) {
           case "touchstart":
            mouseEventType = "mousedown";
            break;

           case "touchmove":
            mouseEventType = "mousemove";
            break;
          }
          var mouseEvent = {
            type: mouseEventType,
            button: 0,
            pageX: firstTouch.clientX,
            pageY: firstTouch.clientY
          };
          SDL.events.push(mouseEvent);
        }
        for (var touch of touches) {
          SDL.events.push({
            type: event.type,
            touch
          });
        }
        break;
      }

     case "touchend":
      {
        event.preventDefault();
        // Remove the entry in the SDL.downFingers hash
        // because the finger is no longer down.
        for (var touch of event.changedTouches) {
          if (SDL.downFingers[touch.identifier] === true) {
            delete SDL.downFingers[touch.identifier];
          }
        }
        var mouseEvent = {
          type: "mouseup",
          button: 0,
          pageX: event.changedTouches[0].clientX,
          pageY: event.changedTouches[0].clientY
        };
        SDL.DOMButtons[0] = 0;
        SDL.events.push(mouseEvent);
        for (var touch of event.changedTouches) {
          SDL.events.push({
            type: "touchend",
            touch
          });
        }
        break;
      }

     case "DOMMouseScroll":
     case "mousewheel":
     case "wheel":
      // Flip the wheel direction to translate from browser wheel direction
      // (+:down) to SDL direction (+:up)
      var delta = -Browser.getMouseWheelDelta(event);
      // Quantize to integer so that minimum scroll is at least +/- 1.
      delta = (delta == 0) ? 0 : (delta > 0 ? Math.max(delta, 1) : Math.min(delta, -1));
      // Simulate old-style SDL events representing mouse wheel input as buttons
      // Subtract one since JS->C marshalling is defined to add one back.
      var button = (delta > 0 ? SDL_BUTTON_WHEELUP : SDL_BUTTON_WHEELDOWN) - 1;
      SDL.events.push({
        type: "mousedown",
        button,
        pageX: event.pageX,
        pageY: event.pageY
      });
      SDL.events.push({
        type: "mouseup",
        button,
        pageX: event.pageX,
        pageY: event.pageY
      });
      // Pass a delta motion event.
      SDL.events.push({
        type: "wheel",
        deltaX: 0,
        deltaY: delta
      });
      // If we don't prevent this, then 'wheel' event will be sent again by
      // the browser as 'DOMMouseScroll' and we will receive this same event
      // the second time.
      event.preventDefault();
      break;

     case "mousemove":
      if (SDL.DOMButtons[0] === 1) {
        SDL.events.push({
          type: "touchmove",
          touch: {
            identifier: 0,
            deviceID: SDL_TOUCH_MOUSEID,
            pageX: event.pageX,
            pageY: event.pageY
          }
        });
      }

     // fall through
      case "keydown":
     case "keyup":
     case "keypress":
     case "mousedown":
     case "mouseup":
      // If we preventDefault on keydown events, the subsequent keypress events
      // won't fire. However, it's fine (and in some cases necessary) to
      // preventDefault for keys that don't generate a character. Otherwise,
      // preventDefault is the right thing to do in general.
      if (event.type !== "keydown" || (!SDL.unicode && !SDL.textInput) || (event.key == "Backspace" || event.key == "Tab")) {
        event.preventDefault();
      }
      if (event.type == "mousedown") {
        SDL.DOMButtons[event.button] = 1;
        SDL.events.push({
          type: "touchstart",
          touch: {
            identifier: 0,
            deviceID: SDL_TOUCH_MOUSEID,
            pageX: event.pageX,
            pageY: event.pageY
          }
        });
      } else if (event.type == "mouseup") {
        // ignore extra ups, can happen if we leave the canvas while pressing down, then return,
        // since we add a mouseup in that case
        if (!SDL.DOMButtons[event.button]) {
          return;
        }
        SDL.events.push({
          type: "touchend",
          touch: {
            identifier: 0,
            deviceID: SDL_TOUCH_MOUSEID,
            pageX: event.pageX,
            pageY: event.pageY
          }
        });
        SDL.DOMButtons[event.button] = 0;
      }
      // We can only request fullscreen as the result of user input.
      // Due to this limitation, we toggle a boolean on keydown which
      // SDL_WM_ToggleFullScreen will check and subsequently set another
      // flag indicating for us to request fullscreen on the following
      // keyup. This isn't perfect, but it enables SDL_WM_ToggleFullScreen
      // to work as the result of a keypress (which is an extremely
      // common use case).
      if (event.type === "keydown" || event.type === "mousedown") {
        SDL.canRequestFullscreen = true;
      } else if (event.type === "keyup" || event.type === "mouseup") {
        if (SDL.isRequestingFullscreen) {
          Module["requestFullscreen"](/*lockPointer=*/ true, /*resizeCanvas=*/ true);
          SDL.isRequestingFullscreen = false;
        }
        SDL.canRequestFullscreen = false;
      }
      // SDL expects a unicode character to be passed to its keydown events.
      // Unfortunately, the browser APIs only provide a charCode property on
      // keypress events, so we must backfill in keydown events with their
      // subsequent keypress event's charCode.
      if (event.type === "keypress" && SDL.savedKeydown) {
        // charCode is read-only
        SDL.savedKeydown.keypressCharCode = event.charCode;
        SDL.savedKeydown = null;
      } else if (event.type === "keydown") {
        SDL.savedKeydown = event;
      }
      // Don't push keypress events unless SDL_StartTextInput has been called.
      if (event.type !== "keypress" || SDL.textInput) {
        SDL.events.push(event);
      }
      break;

     case "mouseout":
      // Un-press all pressed mouse buttons, because we might miss the release outside of the canvas
      for (var i = 0; i < 3; i++) {
        if (SDL.DOMButtons[i]) {
          SDL.events.push({
            type: "mouseup",
            button: i,
            pageX: event.pageX,
            pageY: event.pageY
          });
          SDL.DOMButtons[i] = 0;
        }
      }
      event.preventDefault();
      break;

     case "focus":
      SDL.events.push(event);
      event.preventDefault();
      break;

     case "blur":
      SDL.events.push(event);
      unpressAllPressedKeys();
      event.preventDefault();
      break;

     case "visibilitychange":
      SDL.events.push({
        type: "visibilitychange",
        visible: !document.hidden
      });
      unpressAllPressedKeys();
      event.preventDefault();
      break;

     case "pagehide":
      if (MainLoop.runner) {
        SDL.events.push(event);
        // Force-run a main event loop, since otherwise this event will never be caught!
        MainLoop.runner();
      }
      return;

     case "resize":
      SDL.events.push(event);
      // manually triggered resize event doesn't have a preventDefault member
      if (event.preventDefault) {
        event.preventDefault();
      }
      break;
    }
    if (SDL.events.length >= 1e4) {
      err("SDL event queue full, dropping events");
      SDL.events = SDL.events.slice(0, 1e4);
    }
    // If we have a handler installed, this will push the events to the app
    // instead of the app polling for them.
    SDL.flushEventsToHandler();
    return;
  },
  lookupKeyCodeForEvent(event) {
    var code = event.keyCode;
    if (code >= 65 && code <= 90) {
      // ASCII A-Z
      code += 32;
    } else {
      // Look up DOM code in the keyCodes table with fallback for ASCII codes
      // which can match between DOM codes and SDL keycodes (allows keyCodes
      // to be smaller).
      code = SDL.keyCodes[code] || (code < 128 ? code : 0);
      // If this is one of the modifier keys (SDLK_LCTRL - SDLK_LGUI), and the event specifies that it is
      // a right key, add 4 to get the right key SDL key code.
      if (event.location === 2 && code >= SDLK_LCTRL && code <= SDLK_LGUI) {
        code += 4;
      }
    }
    return code;
  },
  handleEvent(event) {
    if (event.handled) return;
    event.handled = true;
    switch (event.type) {
     case "touchstart":
     case "touchend":
     case "touchmove":
      {
        Browser.calculateMouseEvent(event);
        break;
      }

     case "keydown":
     case "keyup":
      {
        var down = event.type === "keydown";
        var code = SDL.lookupKeyCodeForEvent(event);
        // Ignore key events that we don't (yet) map to SDL keys
        if (!code) return;
        // Assigning a boolean to HEAP8, that's alright but Closure would like to warn about it.
        // TODO(https://github.com/emscripten-core/emscripten/issues/16311):
        // This is kind of ugly hack.  Perhaps we can find a better way?
        /** @suppress{checkTypes} */ (growMemViews(), HEAP8)[(SDL.keyboardState) + (code)] = down;
        // TODO: lmeta, rmeta, numlock, capslock, KMOD_MODE, KMOD_RESERVED
        SDL.modState = ((growMemViews(), HEAP8)[(SDL.keyboardState) + (SDLK_LCTRL)] ? KMOD_LCTRL : 0) | ((growMemViews(), 
        HEAP8)[(SDL.keyboardState) + (SDLK_LSHIFT)] ? KMOD_LSHIFT : 0) | ((growMemViews(), 
        HEAP8)[(SDL.keyboardState) + (SDLK_LALT)] ? KMOD_LALT : 0) | ((growMemViews(), HEAP8)[(SDL.keyboardState) + (SDLK_RCTRL)] ? KMOD_RCTRL : 0) | ((growMemViews(), 
        HEAP8)[(SDL.keyboardState) + (SDLK_RSHIFT)] ? KMOD_RSHIFT : 0) | ((growMemViews(), 
        HEAP8)[(SDL.keyboardState) + (SDLK_RALT)] ? KMOD_RALT : 0);
        if (down) {
          SDL.keyboardMap.set(code, event.keyCode);
        } else {
          SDL.keyboardMap.delete(code);
        }
        break;
      }

     case "mousedown":
     case "mouseup":
      if (event.type == "mousedown") {
        // SDL_BUTTON(x) is defined as (1 << ((x)-1)).  SDL buttons are 1-3,
        // and DOM buttons are 0-2, so this means that the below formula is
        // correct.
        SDL.buttonState |= 1 << event.button;
      } else if (event.type == "mouseup") {
        SDL.buttonState &= ~(1 << event.button);
      }

     // fall through
      case "mousemove":
      {
        Browser.calculateMouseEvent(event);
        break;
      }
    }
  },
  flushEventsToHandler() {
    if (!SDL.eventHandler) return;
    while (SDL.pollEvent(SDL.eventHandlerTemp)) {
      getWasmTableEntry(SDL.eventHandler)(SDL.eventHandlerContext, SDL.eventHandlerTemp);
    }
  },
  pollEvent(ptr) {
    if (SDL.initFlags & SDL_INIT_JOYSTICK && SDL.joystickEventState) {
      // If SDL_INIT_JOYSTICK was supplied AND the joystick system is configured
      // to automatically query for events, query for joystick events.
      SDL.queryJoysticks();
    }
    if (ptr) {
      while (SDL.events.length > 0) {
        if (SDL.makeCEvent(SDL.events.shift(), ptr) !== false) return 1;
      }
      return 0;
    }
    // XXX: somewhat risky in that we do not check if the event is real or not
    // (makeCEvent returns false) if no pointer supplied
    return SDL.events.length > 0;
  },
  makeCEvent(event, ptr) {
    if (typeof event === "number") {
      // This is a pointer to a copy of a native C event that was SDL_PushEvent'ed
      _memcpy(ptr, event, 28);
      _free(event);
      // the copy is no longer needed
      return;
    }
    SDL.handleEvent(event);
    switch (event.type) {
     case "keydown":
     case "keyup":
      {
        var down = event.type === "keydown";
        var key = SDL.lookupKeyCodeForEvent(event);
        // Ignore key events that we don't (yet) map to SDL keys
        if (!key) return false;
        var scan;
        if (key >= SDLK_SCANCODE_MASK) {
          scan = key - SDLK_SCANCODE_MASK;
        } else {
          scan = SDL.scanCodes[key] || key;
        }
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP8)[(ptr) + (8)] = down ? SDL_PRESSED : SDL_RELEASED;
        (growMemViews(), HEAP8)[(ptr) + (9)] = 0;
        // TODO
        (growMemViews(), HEAP32)[(((ptr) + (12)) >> 2)] = scan;
        (growMemViews(), HEAP32)[(((ptr) + (16)) >> 2)] = key;
        (growMemViews(), HEAP16)[(((ptr) + (20)) >> 1)] = SDL.modState;
        // some non-character keys (e.g. backspace and tab) won't have keypressCharCode set, fill in with the keyCode.
        (growMemViews(), HEAP32)[(((ptr) + (24)) >> 2)] = event.keypressCharCode || key;
        break;
      }

     case "keypress":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        // Not filling in windowID for now
        stringToUTF8(String.fromCharCode(event.charCode), ptr + 8, 4);
        break;
      }

     case "mousedown":
     case "mouseup":
     case "mousemove":
      {
        if (event.type != "mousemove") {
          var down = event.type === "mousedown";
          (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
          (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = 0;
          (growMemViews(), HEAP32)[(((ptr) + (8)) >> 2)] = 0;
          (growMemViews(), HEAP32)[(((ptr) + (12)) >> 2)] = 0;
          (growMemViews(), HEAP8)[(ptr) + (16)] = event.button + 1;
          // DOM buttons are 0-2, SDL 1-3
          (growMemViews(), HEAP8)[(ptr) + (17)] = down ? SDL_PRESSED : SDL_RELEASED;
          (growMemViews(), HEAP32)[(((ptr) + (20)) >> 2)] = Browser.mouseX;
          (growMemViews(), HEAP32)[(((ptr) + (24)) >> 2)] = Browser.mouseY;
        } else {
          (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
          (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = 0;
          (growMemViews(), HEAP32)[(((ptr) + (8)) >> 2)] = 0;
          (growMemViews(), HEAP32)[(((ptr) + (12)) >> 2)] = 0;
          (growMemViews(), HEAP32)[(((ptr) + (16)) >> 2)] = SDL.buttonState;
          (growMemViews(), HEAP32)[(((ptr) + (20)) >> 2)] = Browser.mouseX;
          (growMemViews(), HEAP32)[(((ptr) + (24)) >> 2)] = Browser.mouseY;
          (growMemViews(), HEAP32)[(((ptr) + (28)) >> 2)] = Browser.mouseMovementX;
          (growMemViews(), HEAP32)[(((ptr) + (32)) >> 2)] = Browser.mouseMovementY;
        }
        break;
      }

     case "wheel":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP32)[(((ptr) + (16)) >> 2)] = event.deltaX;
        (growMemViews(), HEAP32)[(((ptr) + (20)) >> 2)] = event.deltaY;
        break;
      }

     case "touchstart":
     case "touchend":
     case "touchmove":
      {
        var touch = event.touch;
        if (!Browser.touches[touch.identifier]) break;
        var canvas = Browser.getCanvas();
        var x = Browser.touches[touch.identifier].x / canvas.width;
        var y = Browser.touches[touch.identifier].y / canvas.height;
        var lx = Browser.lastTouches[touch.identifier].x / canvas.width;
        var ly = Browser.lastTouches[touch.identifier].y / canvas.height;
        var dx = x - lx;
        var dy = y - ly;
        touch.deviceID ??= SDL.TOUCH_DEFAULT_ID;
        if (!dx && !dy && event.type === "touchmove") return false;
        // don't send these if nothing happened
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = _SDL_GetTicks();
        (growMemViews(), HEAP64)[(((ptr) + (8)) >> 3)] = BigInt(touch.deviceID);
        (growMemViews(), HEAP64)[(((ptr) + (16)) >> 3)] = BigInt(touch.identifier);
        (growMemViews(), HEAPF32)[(((ptr) + (24)) >> 2)] = x;
        (growMemViews(), HEAPF32)[(((ptr) + (28)) >> 2)] = y;
        (growMemViews(), HEAPF32)[(((ptr) + (32)) >> 2)] = dx;
        (growMemViews(), HEAPF32)[(((ptr) + (36)) >> 2)] = dy;
        if (touch.force !== undefined) {
          (growMemViews(), HEAPF32)[(((ptr) + (40)) >> 2)] = touch.force;
        } else {
          // No pressure data, send a digital 0/1 pressure.
          (growMemViews(), HEAPF32)[(((ptr) + (40)) >> 2)] = event.type == "touchend" ? 0 : 1;
        }
        break;
      }

     case "pagehide":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        break;
      }

     case "resize":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = event.w;
        (growMemViews(), HEAP32)[(((ptr) + (8)) >> 2)] = event.h;
        break;
      }

     case "joystick_button_up":
     case "joystick_button_down":
      {
        var state = event.type === "joystick_button_up" ? SDL_RELEASED : SDL_PRESSED;
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP8)[(ptr) + (4)] = event.index;
        (growMemViews(), HEAP8)[(ptr) + (5)] = event.button;
        (growMemViews(), HEAP8)[(ptr) + (6)] = state;
        break;
      }

     case "joystick_axis_motion":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP8)[(ptr) + (4)] = event.index;
        (growMemViews(), HEAP8)[(ptr) + (5)] = event.axis;
        (growMemViews(), HEAP32)[(((ptr) + (8)) >> 2)] = SDL.joystickAxisValueConversion(event.value);
        break;
      }

     case "focus":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = 0;
        (growMemViews(), HEAP8)[(ptr) + (8)] = SDL_WINDOWEVENT_FOCUS_GAINED;
        break;
      }

     case "blur":
      {
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = 0;
        (growMemViews(), HEAP8)[(ptr) + (8)] = SDL_WINDOWEVENT_FOCUS_LOST;
        break;
      }

     case "visibilitychange":
      {
        var visibilityEventID = event.visible ? SDL_WINDOWEVENT_SHOWN : SDL_WINDOWEVENT_HIDDEN;
        (growMemViews(), HEAP32)[((ptr) >> 2)] = SDL.DOMEventToSDLEvent[event.type];
        (growMemViews(), HEAP32)[(((ptr) + (4)) >> 2)] = 0;
        (growMemViews(), HEAP8)[(ptr) + (8)] = visibilityEventID;
        break;
      }

     default:
      abort(`Unhandled SDL event: ${event.type}`);
    }
  },
  makeFontString(height, fontName) {
    if (fontName[0] != "'" && fontName[0] != '"') {
      // https://developer.mozilla.org/ru/docs/Web/CSS/font-family
      // Font family names containing whitespace should be quoted.
      // BTW, quote all font names is easier than searching spaces
      fontName = `"${fontName}"`;
    }
    return height + "px " + fontName + ", serif";
  },
  estimateTextWidth(fontData, text) {
    var h = fontData.size;
    var fontString = SDL.makeFontString(h, fontData.name);
    var tempCtx = SDL.ttfContext;
    tempCtx.font = fontString;
    var ret = tempCtx.measureText(text).width | 0;
    return ret;
  },
  allocateChannels(num) {
    // called from Mix_AllocateChannels and init
    if (SDL.numChannels >= num && num != 0) return;
    SDL.numChannels = num;
    SDL.channels = [];
    for (var i = 0; i < num; i++) {
      SDL.channels[i] = {
        audio: null,
        volume: 1
      };
    }
  },
  setGetVolume(info, volume) {
    if (!info) return 0;
    var ret = info.volume * MIX_MAX_VOLUME;
    if (volume != -1) {
      info.volume = Math.min(Math.max(volume, 0), MIX_MAX_VOLUME) / MIX_MAX_VOLUME;
      if (info.audio) {
        try {
          info.audio.volume = info.volume;
          // For <audio> element
          if (info.audio.webAudioGainNode) info.audio.webAudioGainNode["gain"]["value"] = info.volume;
        } catch (e) {
          err(`setGetVolume failed to set audio volume: ${e}`);
        }
      }
    }
    return ret;
  },
  setPannerPosition(info, x, y, z) {
    info?.audio?.webAudioPannerNode?.["setPosition"](x, y, z);
  },
  playWebAudio(audio) {
    if (!audio) return;
    if (audio.webAudioNode) return;
    // This instance is already playing, don't start again.
    if (!SDL.webAudioAvailable()) return;
    try {
      var webAudio = audio.resource.webAudio;
      audio.paused = false;
      if (!webAudio.decodedBuffer) {
        if (webAudio.onDecodeComplete === undefined) {
          abort("Cannot play back audio object that was not loaded");
        }
        webAudio.onDecodeComplete.push(() => {
          if (!audio.paused) SDL.playWebAudio(audio);
        });
        return;
      }
      audio.webAudioNode = SDL.audioContext["createBufferSource"]();
      audio.webAudioNode["buffer"] = webAudio.decodedBuffer;
      audio.webAudioNode["loop"] = audio.loop;
      audio.webAudioNode["onended"] = audio["onended"];
      // For <media> element compatibility, route the onended signal to the instance.
      audio.webAudioPannerNode = SDL.audioContext["createPanner"]();
      // avoid Chrome bug
      // If posz = 0, the sound will come from only the right.
      // By posz = -0.5 (slightly ahead), the sound will come from right and left correctly.
      audio.webAudioPannerNode["setPosition"](0, 0, -.5);
      audio.webAudioPannerNode["panningModel"] = "equalpower";
      // Add an intermediate gain node to control volume.
      audio.webAudioGainNode = SDL.audioContext["createGain"]();
      audio.webAudioGainNode["gain"]["value"] = audio.volume;
      audio.webAudioNode["connect"](audio.webAudioPannerNode);
      audio.webAudioPannerNode["connect"](audio.webAudioGainNode);
      audio.webAudioGainNode["connect"](SDL.audioContext["destination"]);
      audio.webAudioNode["start"](0, audio.currentPosition);
      audio.startTime = SDL.audioContext["currentTime"] - audio.currentPosition;
    } catch (e) {
      err(`playWebAudio failed: ${e}`);
    }
  },
  pauseWebAudio(audio) {
    if (!audio) return;
    if (audio.webAudioNode) {
      try {
        // Remember where we left off, so that if/when we resume, we can
        // restart the playback at a proper place.
        audio.currentPosition = (SDL.audioContext["currentTime"] - audio.startTime) % audio.resource.webAudio.decodedBuffer.duration;
        // Important: When we reach here, the audio playback is stopped by the
        // user. But when calling .stop() below, the Web Audio graph will send
        // the onended signal, but we don't want to process that, since
        // pausing should not clear/destroy the audio channel.
        audio.webAudioNode["onended"] = undefined;
        audio.webAudioNode.stop(0);
        // 0 is a default parameter, but WebKit is confused by it #3861
        audio.webAudioNode = undefined;
      } catch (e) {
        err(`pauseWebAudio failed: ${e}`);
      }
    }
    audio.paused = true;
  },
  openAudioContext() {
    // Initialize Web Audio API if we haven't done so yet. Note: Only
    // initialize Web Audio context ever once on the web page, since
    // initializing multiple times fails on Chrome saying 'audio resources
    // have been exhausted'.
    if (!SDL.audioContext && globalThis.AudioContext) {
      SDL.audioContext = new AudioContext;
    }
  },
  webAudioAvailable: () => !!SDL.audioContext,
  fillWebAudioBufferFromHeap(heapPtr, sizeSamplesPerChannel, dstAudioBuffer) {
    // The input audio data is interleaved across the channels, i.e. [L, R, L,
    // R, L, R, ...] and is either 8-bit, 16-bit or float as supported by the
    // SDL API. The output audio wave data for Web Audio API must be in planar
    // buffers of [-1,1]-normalized Float32 data, so perform a buffer
    // conversion for the data.
    var audio = SDL.audio;
    var numChannels = audio.channels;
    for (var c = 0; c < numChannels; ++c) {
      var channelData = dstAudioBuffer["getChannelData"](c);
      if (channelData.length != sizeSamplesPerChannel) {
        abort(`Web Audio output buffer length mismatch! Destination size: ${channelData.length} samples vs expected ${sizeSamplesPerChannel} samples!`);
      }
      if (audio.format == AUDIO_S16LSB) {
        for (var j = 0; j < sizeSamplesPerChannel; ++j) {
          channelData[j] = ((growMemViews(), HEAP16)[(((heapPtr) + ((j * numChannels + c) * 2)) >> 1)]) / 32768;
        }
      } else if (audio.format == AUDIO_U8) {
        for (var j = 0; j < sizeSamplesPerChannel; ++j) {
          var v = ((growMemViews(), HEAP8)[(heapPtr) + (j * numChannels + c)]);
          channelData[j] = ((v >= 0) ? v - 128 : v + 128) / 128;
        }
      } else if (audio.format == AUDIO_F32) {
        for (var j = 0; j < sizeSamplesPerChannel; ++j) {
          channelData[j] = ((growMemViews(), HEAPF32)[(((heapPtr) + ((j * numChannels + c) * 4)) >> 2)]);
        }
      } else {
        abort(`Invalid SDL audio format ${audio.format}!`);
      }
    }
  },
  joystickEventState: 1,
  lastJoystickState: new Map,
  joystickNamePool: {},
  recordJoystickState(joystick, state) {
    // Standardize button state.
    var buttons = [];
    for (var button of state.buttons) {
      buttons.push(button.pressed);
    }
    SDL.lastJoystickState.set(joystick, {
      buttons,
      axes: state.axes.slice(0),
      timestamp: state.timestamp,
      index: state.index,
      id: state.id
    });
  },
  queryJoysticks() {
    for (var [joystick, prevState] of SDL.lastJoystickState) {
      var state = SDL.getGamepad(joystick - 1);
      // If joystick was removed, state returns null.
      if (!state) continue;
      // Check only if the timestamp has differed.
      // NOTE: Timestamp is not available in Firefox.
      // NOTE: Timestamp is currently not properly set for the GearVR controller
      //       on Samsung Internet: it is always zero.
      if (typeof state.timestamp !== "number" || state.timestamp != prevState.timestamp || !state.timestamp) {
        var i;
        for (i = 0; i < state.buttons.length; i++) {
          var buttonState = state.buttons[i].pressed;
          // NOTE: The previous state already has a boolean representation of
          //       its button, so no need to standardize its button state here.
          if (buttonState !== prevState.buttons[i]) {
            // Insert button-press event.
            SDL.events.push({
              type: buttonState ? "joystick_button_down" : "joystick_button_up",
              joystick,
              index: joystick - 1,
              button: i
            });
          }
        }
        for (i = 0; i < state.axes.length; i++) {
          if (state.axes[i] !== prevState.axes[i]) {
            // Insert axes-change event.
            SDL.events.push({
              type: "joystick_axis_motion",
              joystick,
              index: joystick - 1,
              axis: i,
              value: state.axes[i]
            });
          }
        }
        SDL.recordJoystickState(joystick, state);
      }
    }
  },
  joystickAxisValueConversion(value) {
    // Make sure value is properly clamped
    value = Math.min(1, Math.max(value, -1));
    // Ensures that 0 is 0, 1 is 32767, and -1 is 32768.
    return Math.ceil(((value + 1) * 32767.5) - 32768);
  },
  getGamepads() {
    return navigator.getGamepads?.() ?? [];
  },
  getGamepad(deviceIndex) {
    var gamepads = SDL.getGamepads();
    if (gamepads.length > deviceIndex && deviceIndex >= 0) {
      return gamepads[deviceIndex];
    }
    return null;
  }
};

function _SDL_GL_SetAttribute(attr, value) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(2, 0, 1, attr, value);
  if (!(attr in SDL.glAttributes)) {
    abort(`Unknown SDL GL attribute (${attr}). Please check if your SDL version is supported.`);
  }
  SDL.glAttributes[attr] = value;
}

function _SDL_GL_SwapBuffers() {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(5, 0, 1);
  return Browser.doSwapBuffers?.();
}

function _SDL_GetCurrentDisplayMode(...args) {
  abort("missing function: SDL_GetCurrentDisplayMode");
}

_SDL_GetCurrentDisplayMode.stub = true;

var lengthBytesUTF8 = str => {
  var len = 0;
  for (var i = 0; i < str.length; ++i) {
    var u = str.codePointAt(i);
    if (u <= 127) {
      len++;
    } else if (u <= 2047) {
      len += 2;
    } else if (u <= 65535) {
      len += 3;
    } else {
      len += 4;
      // Gotcha: if codePoint is over 0xFFFF, it is represented as a surrogate pair in UTF-16.
      // We need to manually skip over the second code unit for correct iteration.
      i++;
    }
  }
  return len;
};

var stringToNewUTF8 = str => {
  var size = lengthBytesUTF8(str) + 1;
  var ret = _malloc(size);
  if (ret) stringToUTF8(str, ret, size);
  return ret;
};

function _SDL_GetError() {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(6, 0, 1);
  SDL.errorMessage ||= stringToNewUTF8("unknown SDL-emscripten error");
  return SDL.errorMessage;
}

function _SDL_GetKeyName(key) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(7, 0, 1, key);
  var name = "";
  /* ASCII A-Z or 0-9 */ if ((key >= 97 && key <= 122) || (key >= 48 && key <= 57)) {
    name = String.fromCharCode(key);
  }
  var size = lengthBytesUTF8(name) + 1;
  SDL.keyName = _realloc(SDL.keyName, size);
  stringToUTF8(name, SDL.keyName, size);
  return SDL.keyName;
}

function _SDL_GetVideoInfo() {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(8, 0, 1);
  var ret = _calloc(20, 1);
  var canvas = Browser.getCanvas();
  (growMemViews(), HEAP32)[(((ret) + (12)) >> 2)] = canvas.width;
  (growMemViews(), HEAP32)[(((ret) + (16)) >> 2)] = canvas.height;
  return ret;
}

function _SDL_GetWindowFromID(...args) {
  abort("missing function: SDL_GetWindowFromID");
}

_SDL_GetWindowFromID.stub = true;

function _SDL_GetWindowSize(window, width, height) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(9, 0, 1, window, width, height);
  var canvas = Browser.getCanvas();
  if (width) (growMemViews(), HEAP32)[((width) >> 2)] = canvas.width;
  if (height) (growMemViews(), HEAP32)[((height) >> 2)] = canvas.height;
}

const SDL_FINGERDOWN = 1792;

const SDL_FINGERMOTION = 1794;

const SDL_FINGERUP = 1793;

const SDL_JOYAXISMOTION = 1536;

const SDL_JOYBUTTONDOWN = 1539;

const SDL_JOYBUTTONUP = 1540;

const SDL_KEYDOWN = 768;

const SDL_KEYUP = 769;

const SDL_MOUSEBUTTONDOWN = 1025;

const SDL_MOUSEBUTTONUP = 1026;

const SDL_MOUSEMOTION = 1024;

const SDL_MOUSEWHEEL = 1027;

const SDL_QUIT = 256;

const SDL_TEXTINPUT = 771;

const SDL_VIDEORESIZE = 28673;

const SDL_WINDOWEVENT = 512;

/** @param{number} initFlags */ function _SDL_Init(initFlags) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(10, 0, 1, initFlags);
  SDL.startTime = Date.now();
  SDL.initFlags = initFlags;
  // capture all key events. we just keep down and up, but also capture press to prevent default actions
  if (!false) {
    var keyboardListeningElement = document;
    keyboardListeningElement.addEventListener("keydown", SDL.receiveEvent);
    keyboardListeningElement.addEventListener("keyup", SDL.receiveEvent);
    keyboardListeningElement.addEventListener("keypress", SDL.receiveEvent);
    window.addEventListener("focus", SDL.receiveEvent);
    window.addEventListener("blur", SDL.receiveEvent);
    document.addEventListener("visibilitychange", SDL.receiveEvent);
  }
  window.addEventListener("pagehide", SDL.receiveEvent);
  SDL.keyboardState = _calloc(65536, 1);
  // Our SDL needs 512, but 64K is safe for older SDLs
  // Initialize this structure carefully for closure
  SDL.DOMEventToSDLEvent["keydown"] = SDL_KEYDOWN;
  SDL.DOMEventToSDLEvent["keyup"] = SDL_KEYUP;
  SDL.DOMEventToSDLEvent["keypress"] = SDL_TEXTINPUT;
  SDL.DOMEventToSDLEvent["mousedown"] = SDL_MOUSEBUTTONDOWN;
  SDL.DOMEventToSDLEvent["mouseup"] = SDL_MOUSEBUTTONUP;
  SDL.DOMEventToSDLEvent["mousemove"] = SDL_MOUSEMOTION;
  SDL.DOMEventToSDLEvent["wheel"] = SDL_MOUSEWHEEL;
  SDL.DOMEventToSDLEvent["touchstart"] = SDL_FINGERDOWN;
  SDL.DOMEventToSDLEvent["touchend"] = SDL_FINGERUP;
  SDL.DOMEventToSDLEvent["touchmove"] = SDL_FINGERMOTION;
  SDL.DOMEventToSDLEvent["pagehide"] = SDL_QUIT;
  SDL.DOMEventToSDLEvent["resize"] = SDL_VIDEORESIZE;
  SDL.DOMEventToSDLEvent["visibilitychange"] = SDL_WINDOWEVENT;
  SDL.DOMEventToSDLEvent["focus"] = SDL_WINDOWEVENT;
  SDL.DOMEventToSDLEvent["blur"] = SDL_WINDOWEVENT;
  // These are not technically DOM events; the HTML gamepad API is poll-based.
  // However, we define them here, as the rest of the SDL code assumes that
  // all SDL events originate as DOM events.
  SDL.DOMEventToSDLEvent["joystick_axis_motion"] = SDL_JOYAXISMOTION;
  SDL.DOMEventToSDLEvent["joystick_button_down"] = SDL_JOYBUTTONDOWN;
  SDL.DOMEventToSDLEvent["joystick_button_up"] = SDL_JOYBUTTONUP;
  return 0;
}

function _SDL_PollEvent(ptr) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(11, 0, 1, ptr);
  return SDL.pollEvent(ptr);
}

function _SDL_PushEvent(ptr) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(12, 0, 1, ptr);
  var copy = _malloc(28);
  _memcpy(copy, ptr, 28);
  SDL.events.push(copy);
  return 0;
}

const GLEMU_MAX_CLIP_PLANES = 6;

const GLEMU_MAX_LIGHTS = 8;

const GL_ADD = 260;

const GL_ALPHA_SCALE = 3356;

const GL_ALWAYS = 519;

const GL_BLEND = 3042;

const GL_COMBINE = 34160;

const GL_COMBINE_ALPHA = 34162;

const GL_COMBINE_RGB = 34161;

const GL_CONSTANT = 34166;

const GL_CURRENT_PROGRAM = 35725;

const GL_DECAL = 8449;

const GL_EQUAL = 514;

const GL_EXP2 = 2049;

const GL_GEQUAL = 518;

const GL_GREATER = 516;

const GL_IMMEDIATE_COLOR = 2;

const GL_IMMEDIATE_NORMAL = 1;

const GL_IMMEDIATE_TEXTURE0 = 3;

const GL_IMMEDIATE_VERTEX = 0;

const GL_INTERPOLATE = 34165;

const GL_LEQUAL = 515;

const GL_LESS = 513;

const GL_LINEAR = 9729;

const GL_MAX_TEMP_BUFFER_SIZE = 2097152;

const GL_MODULATE = 8448;

const GL_NEVER = 512;

const GL_NOTEQUAL = 517;

const GL_ONE_MINUS_SRC_ALPHA = 771;

const GL_ONE_MINUS_SRC_COLOR = 769;

const GL_OPERAND0_ALPHA = 34200;

const GL_OPERAND0_RGB = 34192;

const GL_OPERAND1_ALPHA = 34201;

const GL_OPERAND1_RGB = 34193;

const GL_OPERAND2_ALPHA = 34202;

const GL_OPERAND2_RGB = 34194;

const GL_PREVIOUS = 34168;

const GL_PRIMARY_COLOR = 34167;

const GL_QUADS = 7;

const GL_REPLACE = 7681;

const GL_RGB_SCALE = 34163;

const GL_SRC0_ALPHA = 34184;

const GL_SRC0_RGB = 34176;

const GL_SRC1_ALPHA = 34185;

const GL_SRC1_RGB = 34177;

const GL_SRC2_ALPHA = 34186;

const GL_SRC2_RGB = 34178;

const GL_SRC_ALPHA = 770;

const GL_SRC_COLOR = 768;

const GL_SUBTRACT = 34023;

const GL_TEXTURE = 5890;

const GL_TEXTURE0 = 33984;

const GL_TEXTURE_1D = 3552;

const GL_TEXTURE_2D = 3553;

const GL_TEXTURE_3D = 32879;

const GL_TEXTURE_CUBE_MAP = 34067;

const GL_TEXTURE_ENV = 8960;

const GL_TEXTURE_ENV_COLOR = 8705;

const GL_TEXTURE_ENV_MODE = 8704;

const GL_TRIANGLE_FAN = 6;

var GLctx;

/** @type {!Uint16Array} */ var HEAPU16;

const POINTER_MAX = 4294967295;

function ptrToString(ptr) {
  // Convert to 32-bit unsigned value
  ptr >>>= 0;
  return "0x" + ptr.toString(16).padStart(8, "0");
}

var webglBufferSubData = (target, offset, size, data, src = (growMemViews(), HEAPU8)) => {
  GLctx.bufferSubData(target, offset, src.subarray(data, data + size));
};

var _emscripten_glActiveTexture = x0 => GLctx.activeTexture(x0);

var _emscripten_glDisable = x0 => GLctx.disable(x0);

var _emscripten_glEnable = x0 => GLctx.enable(x0);

const EM_FUNC_SIG_PARAM_I = 0;

const EM_FUNC_SIG_PARAM_B = 4;

const EM_FUNC_SIG_PARAM_F = 2;

const EM_FUNC_SIG_PARAM_J = 1;

const GL_ARRAY_BUFFER_BINDING = 34964;

const GL_COMPRESSED_TEXTURE_FORMATS = 34467;

const GL_ELEMENT_ARRAY_BUFFER_BINDING = 34965;

const GL_FRAMEBUFFER_BINDING = 36006;

const GL_INVALID_ENUM = 1280;

const GL_INVALID_VALUE = 1281;

const GL_NUM_COMPRESSED_TEXTURE_FORMATS = 34466;

const GL_NUM_SHADER_BINARY_FORMATS = 36345;

const GL_RENDERBUFFER_BINDING = 36007;

const GL_SHADER_BINARY_FORMATS = 36344;

const GL_SHADER_COMPILER = 36346;

const GL_TEXTURE_BINDING_2D = 32873;

const GL_TEXTURE_BINDING_CUBE_MAP = 34068;

const GL_VERTEX_ARRAY_BINDING = 34229;

var writeI53ToI64 = (ptr, num) => {
  (growMemViews(), HEAPU32)[((ptr) >> 2)] = num;
  var lower = (growMemViews(), HEAPU32)[((ptr) >> 2)];
  (growMemViews(), HEAPU32)[(((ptr) + (4)) >> 2)] = (num - lower) / 4294967296;
};

var emscriptenWebGLGet = (name_, p, type) => {
  // Guard against user passing a null pointer.
  // Note that GLES2 spec does not say anything about how passing a null
  // pointer should be treated.  Testing on desktop core GL 3, the application
  // crashes on glGetIntegerv to a null pointer, but better to report an error
  // instead of doing anything random.
  if (!p) {
    GL.recordError(GL_INVALID_VALUE);
    return;
  }
  var ret = undefined;
  switch (name_) {
   // Handle a few trivial GLES values
    case GL_SHADER_COMPILER:
    ret = 1;
    break;

   case GL_SHADER_BINARY_FORMATS:
    if (type != EM_FUNC_SIG_PARAM_I && type != EM_FUNC_SIG_PARAM_J) {
      GL.recordError(GL_INVALID_ENUM);
    }
    // Do not write anything to the out pointer, since no binary formats are
    // supported.
    return;

   case GL_NUM_SHADER_BINARY_FORMATS:
    ret = 0;
    break;

   case GL_NUM_COMPRESSED_TEXTURE_FORMATS:
    // WebGL doesn't have GL_NUM_COMPRESSED_TEXTURE_FORMATS (it's obsolete
    // since GL_COMPRESSED_TEXTURE_FORMATS returns a JS array that can be
    // queried for length), so implement it ourselves to allow C++ GLES2
    // code to get the length.
    var formats = GLctx.getParameter(GL_COMPRESSED_TEXTURE_FORMATS);
    ret = formats ? formats.length : 0;
    break;
  }
  if (ret === undefined) {
    var result = GLctx.getParameter(name_);
    switch (typeof result) {
     case "number":
      ret = result;
      break;

     case "boolean":
      ret = result ? 1 : 0;
      break;

     case "string":
      GL.recordError(GL_INVALID_ENUM);
      return;

     case "object":
      if (result === null) {
        // null is a valid result for some (e.g., which buffer is bound -
        // perhaps nothing is bound), but otherwise can mean an invalid
        // name_, which we need to report as an error
        switch (name_) {
         case GL_ARRAY_BUFFER_BINDING:
         case GL_CURRENT_PROGRAM:
         case GL_ELEMENT_ARRAY_BUFFER_BINDING:
         case GL_FRAMEBUFFER_BINDING:
         // or GL_DRAW_FRAMEBUFFER_BINDING
          case GL_RENDERBUFFER_BINDING:
         case GL_TEXTURE_BINDING_2D:
         case GL_VERTEX_ARRAY_BINDING:
         // or WebGL 1 extension OES_vertex_array_object GL_VERTEX_ARRAY_BINDING_OES
          case GL_TEXTURE_BINDING_CUBE_MAP:
          {
            ret = 0;
            break;
          }

         default:
          {
            GL.recordError(GL_INVALID_ENUM);
            return;
          }
        }
      } else if (result instanceof Float32Array || result instanceof Uint32Array || result instanceof Int32Array || result instanceof Array) {
        for (var i = 0; i < result.length; ++i) {
          switch (type) {
           case EM_FUNC_SIG_PARAM_I:
            (growMemViews(), HEAP32)[(((p) + (i * 4)) >> 2)] = result[i];
            break;

           case EM_FUNC_SIG_PARAM_F:
            (growMemViews(), HEAPF32)[(((p) + (i * 4)) >> 2)] = result[i];
            break;

           case EM_FUNC_SIG_PARAM_B:
            (growMemViews(), HEAP8)[(p) + (i)] = result[i] ? 1 : 0;
            break;
          }
        }
        return;
      } else {
        try {
          ret = result.name | 0;
        } catch (e) {
          GL.recordError(GL_INVALID_ENUM);
          err(`GL_INVALID_ENUM in glGet${type}v: Unknown object returned from WebGL getParameter(${name_})! (error: ${e})`);
          return;
        }
      }
      break;

     default:
      GL.recordError(GL_INVALID_ENUM);
      err(`GL_INVALID_ENUM in glGet${type}v: Native code calling glGet${type}v(${name_}) and it returns ${result} of type ${typeof (result)}!`);
      return;
    }
  }
  switch (type) {
   case EM_FUNC_SIG_PARAM_J:
    writeI53ToI64(p, ret);
    break;

   case EM_FUNC_SIG_PARAM_I:
    (growMemViews(), HEAP32)[((p) >> 2)] = ret;
    break;

   case EM_FUNC_SIG_PARAM_F:
    (growMemViews(), HEAPF32)[((p) >> 2)] = ret;
    break;

   case EM_FUNC_SIG_PARAM_B:
    (growMemViews(), HEAP8)[p] = ret ? 1 : 0;
    break;
  }
};

var _emscripten_glGetIntegerv = (name_, p) => emscriptenWebGLGet(name_, p, EM_FUNC_SIG_PARAM_I);

var _emscripten_glTexEnvf = (target, pname, params) => warnOnce("glTexEnvf: TODO");

var _emscripten_glTexEnvfv = (target, pname, params) => warnOnce("glTexEnvfv: TODO");

var _emscripten_glTexEnvi = (target, pname, params) => warnOnce("glTexEnvi: TODO");

var _emscripten_glGetTexEnvfv = (target, pname, param) => abort("GL emulation not initialized!");

var _emscripten_glGetTexEnviv = (target, pname, param) => abort("GL emulation not initialized!");

var GLImmediate = {
  MapTreeLib: null,
  spawnMapTreeLib: () => {
    /**
       * A naive implementation of a map backed by an array, and accessed by
       * naive iteration along the array. (hashmap with only one bucket)
       * @constructor
       */ function CNaiveListMap() {
      var list = [];
      this.insert = function CNaiveListMap_insert(key, val) {
        if (this.contains(key | 0)) return false;
        list.push([ key, val ]);
        return true;
      };
      var __contains_i;
      this.contains = function CNaiveListMap_contains(key) {
        for (__contains_i = 0; __contains_i < list.length; ++__contains_i) {
          if (list[__contains_i][0] === key) return true;
        }
        return false;
      };
      var __get_i;
      this.get = function CNaiveListMap_get(key) {
        for (__get_i = 0; __get_i < list.length; ++__get_i) {
          if (list[__get_i][0] === key) return list[__get_i][1];
        }
        return undefined;
      };
    }
    /**
       * A tree of map nodes.
       * Uses `KeyView`s to allow descending the tree without garbage.
       * Example: {
       *   // Create our map object.
       *   var map = new ObjTreeMap();
       *
       *   // Grab the static keyView for the map.
       *   var keyView = map.GetStaticKeyView();
       *
       *   // Let's make a map for:
       *   // root: <undefined>
       *   //   1: <undefined>
       *   //     2: <undefined>
       *   //       5: "Three, sir!"
       *   //       3: "Three!"
       *
       *   // Note how we can chain together `Reset` and `Next` to
       *   // easily descend based on multiple key fragments.
       *   keyView.Reset().Next(1).Next(2).Next(5).Set("Three, sir!");
       *   keyView.Reset().Next(1).Next(2).Next(3).Set("Three!");
       * }
       * @constructor
       */ function CMapTree() {
      /** @constructor */ function CNLNode() {
        var map = new CNaiveListMap;
        this.child = function CNLNode_child(keyFrag) {
          if (!map.contains(keyFrag | 0)) {
            map.insert(keyFrag | 0, new CNLNode);
          }
          return map.get(keyFrag | 0);
        };
        this.value = undefined;
        this.get = function CNLNode_get() {
          return this.value;
        };
        this.set = function CNLNode_set(val) {
          this.value = val;
        };
      }
      /** @constructor */ function CKeyView(root) {
        var cur;
        this.reset = function CKeyView_reset() {
          cur = root;
          return this;
        };
        this.reset();
        this.next = function CKeyView_next(keyFrag) {
          cur = cur.child(keyFrag);
          return this;
        };
        this.get = function CKeyView_get() {
          return cur.get();
        };
        this.set = function CKeyView_set(val) {
          cur.set(val);
        };
      }
      var root;
      var staticKeyView;
      this.createKeyView = function CNLNode_createKeyView() {
        return new CKeyView(root);
      };
      this.clear = function CNLNode_clear() {
        root = new CNLNode;
        staticKeyView = this.createKeyView();
      };
      this.clear();
      this.getStaticKeyView = function CNLNode_getStaticKeyView() {
        staticKeyView.reset();
        return staticKeyView;
      };
    }
    // Exports:
    return {
      create: () => new CMapTree
    };
  },
  TexEnvJIT: null,
  spawnTexEnvJIT: () => {
    // Our defs:
    var TEXENVJIT_NAMESPACE_PREFIX = "tej_";
    // Not actually constant, as they can be changed between JIT passes:
    var TEX_UNIT_UNIFORM_PREFIX = "uTexUnit";
    var TEX_COORD_VARYING_PREFIX = "vTexCoord";
    var PRIM_COLOR_VARYING = "vPrimColor";
    var TEX_MATRIX_UNIFORM_PREFIX = "uTexMatrix";
    // Static vars:
    var s_texUnits = null;
    //[];
    var s_activeTexture = 0;
    var s_requiredTexUnitsForPass = [];
    // Static funcs:
    function abort_noSupport(info) {
      abort("[TexEnvJIT] ABORT: No support: " + info);
    }
    function abort_sanity(info) {
      abort("[TexEnvJIT] ABORT: Sanity failure: " + info);
    }
    function genTexUnitSampleExpr(texUnitID) {
      var texUnit = s_texUnits[texUnitID];
      var texType = texUnit.getTexType();
      var func = null;
      switch (texType) {
       case GL_TEXTURE_1D:
        func = "texture2D";
        break;

       case GL_TEXTURE_2D:
        func = "texture2D";
        break;

       case GL_TEXTURE_3D:
        return abort_noSupport("No support for 3D textures.");

       case GL_TEXTURE_CUBE_MAP:
        func = "textureCube";
        break;

       default:
        return abort_sanity(`Unknown texType: ${ptrToString(texType)}`);
      }
      var texCoordExpr = TEX_COORD_VARYING_PREFIX + texUnitID;
      if (TEX_MATRIX_UNIFORM_PREFIX != null) {
        texCoordExpr = `(${TEX_MATRIX_UNIFORM_PREFIX}${texUnitID} * ${texCoordExpr})`;
      }
      return `${func}(${TEX_UNIT_UNIFORM_PREFIX}${texUnitID}, ${texCoordExpr}.xy)`;
    }
    function getTypeFromCombineOp(op) {
      switch (op) {
       case GL_SRC_COLOR:
       case GL_ONE_MINUS_SRC_COLOR:
        return "vec3";

       case GL_SRC_ALPHA:
       case GL_ONE_MINUS_SRC_ALPHA:
        return "float";
      }
      return abort_noSupport("Unsupported combiner op: " + ptrToString(op));
    }
    function getCurTexUnit() {
      return s_texUnits[s_activeTexture];
    }
    function genCombinerSourceExpr(texUnitID, constantExpr, previousVar, src, op) {
      var srcExpr = null;
      switch (src) {
       case GL_TEXTURE:
        srcExpr = genTexUnitSampleExpr(texUnitID);
        break;

       case GL_CONSTANT:
        srcExpr = constantExpr;
        break;

       case GL_PRIMARY_COLOR:
        srcExpr = PRIM_COLOR_VARYING;
        break;

       case GL_PREVIOUS:
        srcExpr = previousVar;
        break;

       default:
        return abort_noSupport("Unsupported combiner src: " + ptrToString(src));
      }
      var expr = null;
      switch (op) {
       case GL_SRC_COLOR:
        expr = srcExpr + ".rgb";
        break;

       case GL_ONE_MINUS_SRC_COLOR:
        expr = `(vec3(1.0) - ${srcExpr}.rgb)`;
        break;

       case GL_SRC_ALPHA:
        expr = srcExpr + ".a";
        break;

       case GL_ONE_MINUS_SRC_ALPHA:
        expr = `(1.0 - ${srcExpr}.a)`;
        break;

       default:
        return abort_noSupport("Unsupported combiner op: " + ptrToString(op));
      }
      return expr;
    }
    function valToFloatLiteral(val) {
      if (val == Math.round(val)) return val + ".0";
      return val;
    }
    // Classes:
    /** @constructor */ function CTexEnv() {
      this.mode = GL_MODULATE;
      this.colorCombiner = GL_MODULATE;
      this.alphaCombiner = GL_MODULATE;
      this.colorScale = 1;
      this.alphaScale = 1;
      this.envColor = [ 0, 0, 0, 0 ];
      this.colorSrc = [ GL_TEXTURE, GL_PREVIOUS, GL_CONSTANT ];
      this.alphaSrc = [ GL_TEXTURE, GL_PREVIOUS, GL_CONSTANT ];
      this.colorOp = [ GL_SRC_COLOR, GL_SRC_COLOR, GL_SRC_ALPHA ];
      this.alphaOp = [ GL_SRC_ALPHA, GL_SRC_ALPHA, GL_SRC_ALPHA ];
      // Map GLenums to small values to efficiently pack the enums to bits for tighter access.
      this.traverseKey = {
        // mode
        7681: 0,
        8448: 1,
        260: 2,
        3042: 3,
        8449: 4,
        34160: 5,
        // additional color and alpha combiners
        34023: 3,
        34165: 4,
        // color and alpha src
        5890: 0,
        34166: 1,
        34167: 2,
        34168: 3,
        // color and alpha op
        768: 0,
        769: 1,
        770: 2,
        771: 3
      };
      // The tuple (key0,key1,key2) uniquely identifies the state of the variables in CTexEnv.
      // -1 on key0 denotes 'the whole cached key is dirty'
      this.key0 = -1;
      this.key1 = 0;
      this.key2 = 0;
      this.computeKey0 = function() {
        var k = this.traverseKey;
        var key = k[this.mode] * 1638400;
        // 6 distinct values.
        key += k[this.colorCombiner] * 327680;
        // 5 distinct values.
        key += k[this.alphaCombiner] * 65536;
        // 5 distinct values.
        // The above three fields have 6*5*5=150 distinct values -> 8 bits.
        key += (this.colorScale - 1) * 16384;
        // 10 bits used.
        key += (this.alphaScale - 1) * 4096;
        // 12 bits used.
        key += k[this.colorSrc[0]] * 1024;
        // 14
        key += k[this.colorSrc[1]] * 256;
        // 16
        key += k[this.colorSrc[2]] * 64;
        // 18
        key += k[this.alphaSrc[0]] * 16;
        // 20
        key += k[this.alphaSrc[1]] * 4;
        // 22
        key += k[this.alphaSrc[2]];
        // 24 bits used total.
        return key;
      };
      this.computeKey1 = function() {
        var k = this.traverseKey;
        var key = k[this.colorOp[0]] * 4096;
        key += k[this.colorOp[1]] * 1024;
        key += k[this.colorOp[2]] * 256;
        key += k[this.alphaOp[0]] * 16;
        key += k[this.alphaOp[1]] * 4;
        key += k[this.alphaOp[2]];
        return key;
      };
      // TODO: remove this. The color should not be part of the key!
      this.computeKey2 = function() {
        return this.envColor[0] * 16777216 + this.envColor[1] * 65536 + this.envColor[2] * 256 + 1 + this.envColor[3];
      };
      this.recomputeKey = function() {
        this.key0 = this.computeKey0();
        this.key1 = this.computeKey1();
        this.key2 = this.computeKey2();
      };
      this.invalidateKey = function() {
        this.key0 = -1;
        // The key of this texture unit must be recomputed when rendering the next time.
        GLImmediate.currentRenderer = null;
      };
    }
    /** @constructor */ function CTexUnit() {
      this.env = new CTexEnv;
      this.enabled_tex1D = false;
      this.enabled_tex2D = false;
      this.enabled_tex3D = false;
      this.enabled_texCube = false;
      this.texTypesEnabled = 0;
      // A bitfield combination of the four flags above, used for fast access to operations.
      this.traverseState = function CTexUnit_traverseState(keyView) {
        if (this.texTypesEnabled) {
          if (this.env.key0 == -1) {
            this.env.recomputeKey();
          }
          keyView.next(this.texTypesEnabled | (this.env.key0 << 4));
          keyView.next(this.env.key1);
          keyView.next(this.env.key2);
        } else {
          // For correctness, must traverse a zero value, theoretically a subsequent integer key could collide with this value otherwise.
          keyView.next(0);
        }
      };
    }
    // Class impls:
    CTexUnit.prototype.enabled = function CTexUnit_enabled() {
      return this.texTypesEnabled;
    };
    CTexUnit.prototype.genPassLines = function CTexUnit_genPassLines(passOutputVar, passInputVar, texUnitID) {
      if (!this.enabled()) {
        return [ `vec4 ${passOutputVar} = ${passInputVar};` ];
      }
      var lines = this.env.genPassLines(passOutputVar, passInputVar, texUnitID).join("\n");
      var texLoadLines = "";
      var texLoadRegex = /(texture.*?\(.*?\))/g;
      var loadCounter = 0;
      var load;
      // As an optimization, merge duplicate identical texture loads to one var.
      while (load = texLoadRegex.exec(lines)) {
        var texLoadExpr = load[1];
        var secondOccurrence = lines.slice(load.index + 1).indexOf(texLoadExpr);
        if (secondOccurrence != -1) {
          // And also has a second occurrence of same load expression..
          // Create new var to store the common load.
          var prefix = `${TEXENVJIT_NAMESPACE_PREFIX}env${texUnitID}_`;
          var texLoadVar = `${prefix}texload${loadCounter++}`;
          var texLoadLine = `vec4 ${texLoadVar} = ${texLoadExpr};\n`;
          texLoadLines += texLoadLine + "\n";
          // Store the generated texture load statements in a temp string to not confuse regex search in progress.
          lines = lines.split(texLoadExpr).join(texLoadVar);
          // Reset regex search, since we modified the string.
          texLoadRegex = /(texture.*\(.*\))/g;
        }
      }
      return [ texLoadLines + lines ];
    };
    CTexUnit.prototype.getTexType = function CTexUnit_getTexType() {
      if (this.enabled_texCube) {
        return GL_TEXTURE_CUBE_MAP;
      } else if (this.enabled_tex3D) {
        return GL_TEXTURE_3D;
      } else if (this.enabled_tex2D) {
        return GL_TEXTURE_2D;
      } else if (this.enabled_tex1D) {
        return GL_TEXTURE_1D;
      }
      return 0;
    };
    CTexEnv.prototype.genPassLines = function CTexEnv_genPassLines(passOutputVar, passInputVar, texUnitID) {
      switch (this.mode) {
       case GL_REPLACE:
        {
          /* RGB:
             * Cv = Cs
             * Av = Ap // Note how this is different, and that we'll
             *            need to track the bound texture internalFormat
             *            to get this right.
             *
             * RGBA:
             * Cv = Cs
             * Av = As
             */ return [ `vec4 ${passOutputVar} = ${genTexUnitSampleExpr(texUnitID)};` ];
        }

       case GL_ADD:
        {
          /* RGBA:
             * Cv = Cp + Cs
             * Av = ApAs
             */ var prefix = TEXENVJIT_NAMESPACE_PREFIX + "env" + texUnitID + "_";
          var texVar = prefix + "tex";
          var colorVar = prefix + "color";
          var alphaVar = prefix + "alpha";
          return [ "vec4 " + texVar + " = " + genTexUnitSampleExpr(texUnitID) + ";", "vec3 " + colorVar + " = " + passInputVar + ".rgb + " + texVar + ".rgb;", "float " + alphaVar + " = " + passInputVar + ".a * " + texVar + ".a;", "vec4 " + passOutputVar + " = vec4(" + colorVar + ", " + alphaVar + ");" ];
        }

       case GL_MODULATE:
        {
          /* RGBA:
             * Cv = CpCs
             * Av = ApAs
             */ var line = [ "vec4 " + passOutputVar, " = ", passInputVar, " * ", genTexUnitSampleExpr(texUnitID), ";" ];
          return [ line.join("") ];
        }

       case GL_DECAL:
        {
          /* RGBA:
             * Cv = Cp(1 - As) + CsAs
             * Av = Ap
             */ var prefix = TEXENVJIT_NAMESPACE_PREFIX + "env" + texUnitID + "_";
          var texVar = prefix + "tex";
          var colorVar = prefix + "color";
          var alphaVar = prefix + "alpha";
          return [ "vec4 " + texVar + " = " + genTexUnitSampleExpr(texUnitID) + ";", [ "vec3 " + colorVar + " = ", passInputVar + ".rgb * (1.0 - " + texVar + ".a)", " + ", texVar + ".rgb * " + texVar + ".a", ";" ].join(""), "float " + alphaVar + " = " + passInputVar + ".a;", "vec4 " + passOutputVar + " = vec4(" + colorVar + ", " + alphaVar + ");" ];
        }

       case GL_BLEND:
        {
          /* RGBA:
             * Cv = Cp(1 - Cs) + CcCs
             * Av = As
             */ var prefix = TEXENVJIT_NAMESPACE_PREFIX + "env" + texUnitID + "_";
          var texVar = prefix + "tex";
          var colorVar = prefix + "color";
          var alphaVar = prefix + "alpha";
          return [ "vec4 " + texVar + " = " + genTexUnitSampleExpr(texUnitID) + ";", [ "vec3 " + colorVar + " = ", passInputVar + ".rgb * (1.0 - " + texVar + ".rgb)", " + ", PRIM_COLOR_VARYING + ".rgb * " + texVar + ".rgb", ";" ].join(""), "float " + alphaVar + " = " + texVar + ".a;", "vec4 " + passOutputVar + " = vec4(" + colorVar + ", " + alphaVar + ");" ];
        }

       case GL_COMBINE:
        {
          var prefix = TEXENVJIT_NAMESPACE_PREFIX + "env" + texUnitID + "_";
          var colorVar = prefix + "color";
          var alphaVar = prefix + "alpha";
          var colorLines = this.genCombinerLines(true, colorVar, passInputVar, texUnitID, this.colorCombiner, this.colorSrc, this.colorOp);
          var alphaLines = this.genCombinerLines(false, alphaVar, passInputVar, texUnitID, this.alphaCombiner, this.alphaSrc, this.alphaOp);
          // Generate scale, but avoid generating an identity op that multiplies by one.
          var scaledColor = (this.colorScale == 1) ? colorVar : (colorVar + " * " + valToFloatLiteral(this.colorScale));
          var scaledAlpha = (this.alphaScale == 1) ? alphaVar : (alphaVar + " * " + valToFloatLiteral(this.alphaScale));
          var line = [ "vec4 " + passOutputVar, " = ", "vec4(", scaledColor, ", ", scaledAlpha, ")", ";" ].join("");
          return [].concat(colorLines, alphaLines, [ line ]);
        }
      }
      return abort_noSupport("Unsupported TexEnv mode: " + ptrToString(this.mode));
    };
    CTexEnv.prototype.genCombinerLines = function CTexEnv_getCombinerLines(isColor, outputVar, passInputVar, texUnitID, combiner, srcArr, opArr) {
      var argsNeeded = null;
      switch (combiner) {
       case GL_REPLACE:
        argsNeeded = 1;
        break;

       case GL_MODULATE:
       case GL_ADD:
       case GL_SUBTRACT:
        argsNeeded = 2;
        break;

       case GL_INTERPOLATE:
        argsNeeded = 3;
        break;

       default:
        return abort_noSupport("Unsupported combiner: " + ptrToString(combiner));
      }
      var constantExpr = [ "vec4(", valToFloatLiteral(this.envColor[0]), ", ", valToFloatLiteral(this.envColor[1]), ", ", valToFloatLiteral(this.envColor[2]), ", ", valToFloatLiteral(this.envColor[3]), ")" ].join("");
      var src0Expr = (argsNeeded >= 1) ? genCombinerSourceExpr(texUnitID, constantExpr, passInputVar, srcArr[0], opArr[0]) : null;
      var src1Expr = (argsNeeded >= 2) ? genCombinerSourceExpr(texUnitID, constantExpr, passInputVar, srcArr[1], opArr[1]) : null;
      var src2Expr = (argsNeeded >= 3) ? genCombinerSourceExpr(texUnitID, constantExpr, passInputVar, srcArr[2], opArr[2]) : null;
      var outputType = isColor ? "vec3" : "float";
      var lines = null;
      switch (combiner) {
       case GL_REPLACE:
        {
          lines = [ `${outputType} ${outputVar} = ${src0Expr};` ];
          break;
        }

       case GL_MODULATE:
        {
          lines = [ `${outputType} ${outputVar} = ${src0Expr} * ${src1Expr};` ];
          break;
        }

       case GL_ADD:
        {
          lines = [ `${outputType} ${outputVar} = ${src0Expr} + ${src1Expr};` ];
          break;
        }

       case GL_SUBTRACT:
        {
          lines = [ `${outputType} ${outputVar} = ${src0Expr} - ${src1Expr};` ];
          break;
        }

       case GL_INTERPOLATE:
        {
          var prefix = `${TEXENVJIT_NAMESPACE_PREFIX}env${texUnitID}_`;
          var arg2Var = `${prefix}colorSrc2`;
          var arg2Type = getTypeFromCombineOp(this.colorOp[2]);
          lines = [ `${arg2Type} ${arg2Var} = ${src2Expr};`, `${outputType} ${outputVar} = ${src0Expr} * ${arg2Var} + ${src1Expr} * (1.0 - ${arg2Var});` ];
          break;
        }

       default:
        return abort_sanity("Unmatched TexEnv.colorCombiner?");
      }
      return lines;
    };
    return {
      // Exports:
      init: (gl, specifiedMaxTextureImageUnits) => {
        var maxTexUnits = 0;
        if (specifiedMaxTextureImageUnits) {
          maxTexUnits = specifiedMaxTextureImageUnits;
        } else if (gl) {
          maxTexUnits = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);
        }
        s_texUnits = [];
        for (var i = 0; i < maxTexUnits; i++) {
          s_texUnits.push(new CTexUnit);
        }
      },
      setGLSLVars: (uTexUnitPrefix, vTexCoordPrefix, vPrimColor, uTexMatrixPrefix) => {
        TEX_UNIT_UNIFORM_PREFIX = uTexUnitPrefix;
        TEX_COORD_VARYING_PREFIX = vTexCoordPrefix;
        PRIM_COLOR_VARYING = vPrimColor;
        TEX_MATRIX_UNIFORM_PREFIX = uTexMatrixPrefix;
      },
      genAllPassLines: (resultDest, indentSize = 0) => {
        s_requiredTexUnitsForPass.length = 0;
        // Clear the list.
        var lines = [];
        var lastPassVar = PRIM_COLOR_VARYING;
        for (var i = 0; i < s_texUnits.length; i++) {
          if (!s_texUnits[i].enabled()) continue;
          s_requiredTexUnitsForPass.push(i);
          var prefix = TEXENVJIT_NAMESPACE_PREFIX + "env" + i + "_";
          var passOutputVar = prefix + "result";
          var newLines = s_texUnits[i].genPassLines(passOutputVar, lastPassVar, i);
          lines = lines.concat(newLines, [ "" ]);
          lastPassVar = passOutputVar;
        }
        lines.push(resultDest + " = " + lastPassVar + ";");
        var indent = "";
        for (var i = 0; i < indentSize; i++) indent += " ";
        var output = indent + lines.join("\n" + indent);
        return output;
      },
      getUsedTexUnitList: () => s_requiredTexUnitsForPass,
      getActiveTexture: () => s_activeTexture,
      traverseState: keyView => {
        for (var texUnit of s_texUnits) {
          texUnit.traverseState(keyView);
        }
      },
      getTexUnitType: texUnitID => s_texUnits[texUnitID].getTexType(),
      // Hooks:
      hook_activeTexture: texture => {
        s_activeTexture = texture - GL_TEXTURE0;
        // Check if the current matrix mode is GL_TEXTURE.
        if (GLImmediate.currentMatrix >= 2) {
          // Switch to the corresponding texture matrix stack.
          GLImmediate.currentMatrix = 2 + s_activeTexture;
        }
      },
      hook_enable: cap => {
        var cur = getCurTexUnit();
        switch (cap) {
         case GL_TEXTURE_1D:
          if (!cur.enabled_tex1D) {
            GLImmediate.currentRenderer = null;
            // Renderer state changed, and must be recreated or looked up again.
            cur.enabled_tex1D = true;
            cur.texTypesEnabled |= 1;
          }
          break;

         case GL_TEXTURE_2D:
          if (!cur.enabled_tex2D) {
            GLImmediate.currentRenderer = null;
            cur.enabled_tex2D = true;
            cur.texTypesEnabled |= 2;
          }
          break;

         case GL_TEXTURE_3D:
          if (!cur.enabled_tex3D) {
            GLImmediate.currentRenderer = null;
            cur.enabled_tex3D = true;
            cur.texTypesEnabled |= 4;
          }
          break;

         case GL_TEXTURE_CUBE_MAP:
          if (!cur.enabled_texCube) {
            GLImmediate.currentRenderer = null;
            cur.enabled_texCube = true;
            cur.texTypesEnabled |= 8;
          }
          break;
        }
      },
      hook_disable: cap => {
        var cur = getCurTexUnit();
        switch (cap) {
         case GL_TEXTURE_1D:
          if (cur.enabled_tex1D) {
            GLImmediate.currentRenderer = null;
            // Renderer state changed, and must be recreated or looked up again.
            cur.enabled_tex1D = false;
            cur.texTypesEnabled &= ~1;
          }
          break;

         case GL_TEXTURE_2D:
          if (cur.enabled_tex2D) {
            GLImmediate.currentRenderer = null;
            cur.enabled_tex2D = false;
            cur.texTypesEnabled &= ~2;
          }
          break;

         case GL_TEXTURE_3D:
          if (cur.enabled_tex3D) {
            GLImmediate.currentRenderer = null;
            cur.enabled_tex3D = false;
            cur.texTypesEnabled &= ~4;
          }
          break;

         case GL_TEXTURE_CUBE_MAP:
          if (cur.enabled_texCube) {
            GLImmediate.currentRenderer = null;
            cur.enabled_texCube = false;
            cur.texTypesEnabled &= ~8;
          }
          break;
        }
      },
      hook_texEnvf(target, pname, param) {
        if (target != GL_TEXTURE_ENV) return;
        var env = getCurTexUnit().env;
        switch (pname) {
         case GL_RGB_SCALE:
          if (env.colorScale != param) {
            env.invalidateKey();
            // We changed FFP emulation renderer state.
            env.colorScale = param;
          }
          break;

         case GL_ALPHA_SCALE:
          if (env.alphaScale != param) {
            env.invalidateKey();
            env.alphaScale = param;
          }
          break;

         default:
          err("WARNING: Unhandled `pname` in call to `glTexEnvf`.");
        }
      },
      hook_texEnvi(target, pname, param) {
        if (target != GL_TEXTURE_ENV) return;
        var env = getCurTexUnit().env;
        switch (pname) {
         case GL_TEXTURE_ENV_MODE:
          if (env.mode != param) {
            env.invalidateKey();
            // We changed FFP emulation renderer state.
            env.mode = param;
          }
          break;

         case GL_COMBINE_RGB:
          if (env.colorCombiner != param) {
            env.invalidateKey();
            env.colorCombiner = param;
          }
          break;

         case GL_COMBINE_ALPHA:
          if (env.alphaCombiner != param) {
            env.invalidateKey();
            env.alphaCombiner = param;
          }
          break;

         case GL_SRC0_RGB:
          if (env.colorSrc[0] != param) {
            env.invalidateKey();
            env.colorSrc[0] = param;
          }
          break;

         case GL_SRC1_RGB:
          if (env.colorSrc[1] != param) {
            env.invalidateKey();
            env.colorSrc[1] = param;
          }
          break;

         case GL_SRC2_RGB:
          if (env.colorSrc[2] != param) {
            env.invalidateKey();
            env.colorSrc[2] = param;
          }
          break;

         case GL_SRC0_ALPHA:
          if (env.alphaSrc[0] != param) {
            env.invalidateKey();
            env.alphaSrc[0] = param;
          }
          break;

         case GL_SRC1_ALPHA:
          if (env.alphaSrc[1] != param) {
            env.invalidateKey();
            env.alphaSrc[1] = param;
          }
          break;

         case GL_SRC2_ALPHA:
          if (env.alphaSrc[2] != param) {
            env.invalidateKey();
            env.alphaSrc[2] = param;
          }
          break;

         case GL_OPERAND0_RGB:
          if (env.colorOp[0] != param) {
            env.invalidateKey();
            env.colorOp[0] = param;
          }
          break;

         case GL_OPERAND1_RGB:
          if (env.colorOp[1] != param) {
            env.invalidateKey();
            env.colorOp[1] = param;
          }
          break;

         case GL_OPERAND2_RGB:
          if (env.colorOp[2] != param) {
            env.invalidateKey();
            env.colorOp[2] = param;
          }
          break;

         case GL_OPERAND0_ALPHA:
          if (env.alphaOp[0] != param) {
            env.invalidateKey();
            env.alphaOp[0] = param;
          }
          break;

         case GL_OPERAND1_ALPHA:
          if (env.alphaOp[1] != param) {
            env.invalidateKey();
            env.alphaOp[1] = param;
          }
          break;

         case GL_OPERAND2_ALPHA:
          if (env.alphaOp[2] != param) {
            env.invalidateKey();
            env.alphaOp[2] = param;
          }
          break;

         case GL_RGB_SCALE:
          if (env.colorScale != param) {
            env.invalidateKey();
            env.colorScale = param;
          }
          break;

         case GL_ALPHA_SCALE:
          if (env.alphaScale != param) {
            env.invalidateKey();
            env.alphaScale = param;
          }
          break;

         default:
          err("WARNING: Unhandled `pname` in call to `glTexEnvi`.");
        }
      },
      hook_texEnvfv(target, pname, params) {
        if (target != GL_TEXTURE_ENV) return;
        var env = getCurTexUnit().env;
        switch (pname) {
         case GL_TEXTURE_ENV_COLOR:
          {
            for (var i = 0; i < 4; i++) {
              var param = (growMemViews(), HEAPF32)[(((params) + (i * 4)) >> 2)];
              if (env.envColor[i] != param) {
                env.invalidateKey();
                // We changed FFP emulation renderer state.
                env.envColor[i] = param;
              }
            }
            break;
          }

         default:
          err("WARNING: Unhandled `pname` in call to `glTexEnvfv`.");
        }
      },
      hook_getTexEnviv(target, pname, param) {
        if (target != GL_TEXTURE_ENV) return;
        var env = getCurTexUnit().env;
        switch (pname) {
         case GL_TEXTURE_ENV_MODE:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.mode;
          return;

         case GL_TEXTURE_ENV_COLOR:
          (growMemViews(), HEAP32)[((param) >> 2)] = Math.max(Math.min(env.envColor[0] * 255, 255, -255));
          (growMemViews(), HEAP32)[(((param) + (1)) >> 2)] = Math.max(Math.min(env.envColor[1] * 255, 255, -255));
          (growMemViews(), HEAP32)[(((param) + (2)) >> 2)] = Math.max(Math.min(env.envColor[2] * 255, 255, -255));
          (growMemViews(), HEAP32)[(((param) + (3)) >> 2)] = Math.max(Math.min(env.envColor[3] * 255, 255, -255));
          return;

         case GL_COMBINE_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorCombiner;
          return;

         case GL_COMBINE_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaCombiner;
          return;

         case GL_SRC0_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorSrc[0];
          return;

         case GL_SRC1_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorSrc[1];
          return;

         case GL_SRC2_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorSrc[2];
          return;

         case GL_SRC0_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaSrc[0];
          return;

         case GL_SRC1_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaSrc[1];
          return;

         case GL_SRC2_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaSrc[2];
          return;

         case GL_OPERAND0_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorOp[0];
          return;

         case GL_OPERAND1_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorOp[1];
          return;

         case GL_OPERAND2_RGB:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorOp[2];
          return;

         case GL_OPERAND0_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaOp[0];
          return;

         case GL_OPERAND1_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaOp[1];
          return;

         case GL_OPERAND2_ALPHA:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaOp[2];
          return;

         case GL_RGB_SCALE:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.colorScale;
          return;

         case GL_ALPHA_SCALE:
          (growMemViews(), HEAP32)[((param) >> 2)] = env.alphaScale;
          return;

         default:
          err("WARNING: Unhandled `pname` in call to `glGetTexEnvi`.");
        }
      },
      hook_getTexEnvfv: (target, pname, param) => {
        if (target != GL_TEXTURE_ENV) return;
        var env = getCurTexUnit().env;
        switch (pname) {
         case GL_TEXTURE_ENV_COLOR:
          (growMemViews(), HEAPF32)[((param) >> 2)] = env.envColor[0];
          (growMemViews(), HEAPF32)[(((param) + (4)) >> 2)] = env.envColor[1];
          (growMemViews(), HEAPF32)[(((param) + (8)) >> 2)] = env.envColor[2];
          (growMemViews(), HEAPF32)[(((param) + (12)) >> 2)] = env.envColor[3];
          return;
        }
      }
    };
  },
  vertexData: null,
  vertexDataU8: null,
  tempData: null,
  vertexCounter: 0,
  mode: -1,
  rendererCache: null,
  rendererComponents: [],
  rendererComponentPointer: 0,
  lastRenderer: null,
  lastArrayBuffer: null,
  lastProgram: null,
  lastStride: -1,
  matrix: [],
  matrixStack: [],
  currentMatrix: 0,
  matricesModified: false,
  useTextureMatrix: false,
  NUM_ATTRIBUTES: -1,
  MAX_TEXTURES: -1,
  totalEnabledClientAttributes: 0,
  enabledClientAttributes: [ 0, 0 ],
  clientAttributes: [],
  liveClientAttributes: [],
  currentRenderer: null,
  modifiedClientAttributes: false,
  clientActiveTexture: 0,
  clientColor: null,
  usedTexUnitList: [],
  fixedFunctionProgram: null,
  setClientAttribute(name, size, type, stride, pointer) {
    var attrib = GLImmediate.clientAttributes[name];
    if (!attrib) {
      for (var i = 0; i <= name; i++) {
        // keep flat
        GLImmediate.clientAttributes[i] ||= {
          name,
          size,
          type,
          stride,
          pointer,
          offset: 0
        };
      }
    } else {
      attrib.name = name;
      attrib.size = size;
      attrib.type = type;
      attrib.stride = stride;
      attrib.pointer = pointer;
      attrib.offset = 0;
    }
    GLImmediate.modifiedClientAttributes = true;
  },
  addRendererComponent(name, size, type) {
    if (!GLImmediate.rendererComponents[name]) {
      GLImmediate.rendererComponents[name] = 1;
      GLImmediate.enabledClientAttributes[name] = true;
      GLImmediate.setClientAttribute(name, size, type, 0, GLImmediate.rendererComponentPointer);
      GLImmediate.rendererComponentPointer += size * GL.byteSizeByType[type - GL.byteSizeByTypeRoot];
    } else {
      GLImmediate.rendererComponents[name]++;
    }
  },
  disableBeginEndClientAttributes() {
    for (var i = 0; i < GLImmediate.NUM_ATTRIBUTES; i++) {
      if (GLImmediate.rendererComponents[i]) GLImmediate.enabledClientAttributes[i] = false;
    }
  },
  getRenderer() {
    // If no FFP state has changed that would have forced to re-evaluate which FFP emulation shader to use,
    // we have the currently used renderer in cache, and can immediately return that.
    if (GLImmediate.currentRenderer) {
      return GLImmediate.currentRenderer;
    }
    // return a renderer object given the liveClientAttributes
    // we maintain a cache of renderers, optimized to not generate garbage
    var attributes = GLImmediate.liveClientAttributes;
    var cacheMap = GLImmediate.rendererCache;
    var keyView = cacheMap.getStaticKeyView().reset();
    // By attrib state:
    var enabledAttributesKey = 0;
    for (var attr of attributes) {
      enabledAttributesKey |= 1 << attr.name;
    }
    // To prevent using more than 31 bits add another level to the maptree
    // and reset the enabledAttributesKey for the next glemulation state bits
    keyView.next(enabledAttributesKey);
    enabledAttributesKey = 0;
    // By fog state:
    var fogParam = 0;
    if (GLEmulation.fogEnabled) {
      switch (GLEmulation.fogMode) {
       case GL_EXP2:
        fogParam = 1;
        break;

       case GL_LINEAR:
        fogParam = 2;
        break;

       default:
        // default to GL_EXP
        fogParam = 3;
        break;
      }
    }
    enabledAttributesKey = (enabledAttributesKey << 2) | fogParam;
    // By clip plane mode
    for (var clipPlaneId = 0; clipPlaneId < GLEMU_MAX_CLIP_PLANES; clipPlaneId++) {
      enabledAttributesKey = (enabledAttributesKey << 1) | GLEmulation.clipPlaneEnabled[clipPlaneId];
    }
    // By lighting mode and enabled lights
    enabledAttributesKey = (enabledAttributesKey << 1) | GLEmulation.lightingEnabled;
    for (var lightId = 0; lightId < GLEMU_MAX_LIGHTS; lightId++) {
      enabledAttributesKey = (enabledAttributesKey << 1) | (GLEmulation.lightingEnabled ? GLEmulation.lightEnabled[lightId] : 0);
    }
    // By alpha testing mode
    enabledAttributesKey = (enabledAttributesKey << 3) | (GLEmulation.alphaTestEnabled ? (GLEmulation.alphaTestFunc - GL_NEVER) : 7);
    // By drawing mode:
    enabledAttributesKey = (enabledAttributesKey << 1) | (GLImmediate.mode == GLctx.POINTS ? 1 : 0);
    keyView.next(enabledAttributesKey);
    // By cur program:
    keyView.next(GL.currProgram);
    if (!GL.currProgram) {
      GLImmediate.TexEnvJIT.traverseState(keyView);
    }
    // If we don't already have it, create it.
    var renderer = keyView.get();
    if (!renderer) {
      renderer = GLImmediate.createRenderer();
      GLImmediate.currentRenderer = renderer;
      keyView.set(renderer);
      return renderer;
    }
    GLImmediate.currentRenderer = renderer;
    // Cache the currently used renderer, so later lookups without state changes can get this fast.
    return renderer;
  },
  createRenderer() {
    var useCurrProgram = !!GL.currProgram;
    var hasTextures = false;
    for (var i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
      var texAttribName = GL_IMMEDIATE_TEXTURE0 + i;
      if (!GLImmediate.enabledClientAttributes[texAttribName]) continue;
      hasTextures = true;
    }
    /** @constructor */ function Renderer() {
      this.init = function() {
        // For fixed-function shader generation.
        var uTexUnitPrefix = "u_texUnit";
        var aTexCoordPrefix = "a_texCoord";
        var vTexCoordPrefix = "v_texCoord";
        const vPrimColor = "v_color";
        var uTexMatrixPrefix = GLImmediate.useTextureMatrix ? "u_textureMatrix" : null;
        if (useCurrProgram) {
          if (GL.shaderInfos[GL.programShaders[GL.currProgram][0]].type == GLctx.VERTEX_SHADER) {
            this.vertexShader = GL.shaders[GL.programShaders[GL.currProgram][0]];
            this.fragmentShader = GL.shaders[GL.programShaders[GL.currProgram][1]];
          } else {
            this.vertexShader = GL.shaders[GL.programShaders[GL.currProgram][1]];
            this.fragmentShader = GL.shaders[GL.programShaders[GL.currProgram][0]];
          }
          this.program = GL.programs[GL.currProgram];
          this.usedTexUnitList = [];
        } else {
          // IMPORTANT NOTE: If you parameterize the shader source based on any runtime values
          // in order to create the least expensive shader possible based on the features being
          // used, you should also update the code in the beginning of getRenderer to make sure
          // that you cache the renderer based on the said parameters.
          if (GLEmulation.fogEnabled) {
            switch (GLEmulation.fogMode) {
             case GL_EXP2:
              // fog = exp(-(gl_Fog.density * gl_FogFragCoord)^2)
              var fogFormula = "  float fog = exp(-u_fogDensity * u_fogDensity * ecDistance * ecDistance); \n";
              break;

             case GL_LINEAR:
              // fog = (gl_Fog.end - gl_FogFragCoord) * gl_fog.scale
              var fogFormula = "  float fog = (u_fogEnd - ecDistance) * u_fogScale; \n";
              break;

             default:
              // default to GL_EXP
              // fog = exp(-gl_Fog.density * gl_FogFragCoord)
              var fogFormula = "  float fog = exp(-u_fogDensity * ecDistance); \n";
              break;
            }
          }
          GLImmediate.TexEnvJIT.setGLSLVars(uTexUnitPrefix, vTexCoordPrefix, vPrimColor, uTexMatrixPrefix);
          var fsTexEnvPass = GLImmediate.TexEnvJIT.genAllPassLines("gl_FragColor", 2);
          var texUnitAttribList = "";
          var texUnitVaryingList = "";
          var texUnitUniformList = "";
          var vsTexCoordInits = "";
          this.usedTexUnitList = GLImmediate.TexEnvJIT.getUsedTexUnitList();
          for (var texUnit of this.usedTexUnitList) {
            texUnitAttribList += "attribute vec4 " + aTexCoordPrefix + texUnit + ";\n";
            texUnitVaryingList += "varying vec4 " + vTexCoordPrefix + texUnit + ";\n";
            texUnitUniformList += "uniform sampler2D " + uTexUnitPrefix + texUnit + ";\n";
            vsTexCoordInits += "  " + vTexCoordPrefix + texUnit + " = " + aTexCoordPrefix + texUnit + ";\n";
            if (GLImmediate.useTextureMatrix) {
              texUnitUniformList += "uniform mat4 " + uTexMatrixPrefix + texUnit + ";\n";
            }
          }
          var vsFogVaryingInit = null;
          if (GLEmulation.fogEnabled) {
            vsFogVaryingInit = "  v_fogFragCoord = abs(ecPosition.z);\n";
          }
          var vsPointSizeDefs = null;
          var vsPointSizeInit = null;
          if (GLImmediate.mode == GLctx.POINTS) {
            vsPointSizeDefs = "uniform float u_pointSize;\n";
            vsPointSizeInit = "  gl_PointSize = u_pointSize;\n";
          }
          var vsClipPlaneDefs = "";
          var vsClipPlaneInit = "";
          var fsClipPlaneDefs = "";
          var fsClipPlanePass = "";
          for (var clipPlaneId = 0; clipPlaneId < GLEMU_MAX_CLIP_PLANES; clipPlaneId++) {
            if (GLEmulation.clipPlaneEnabled[clipPlaneId]) {
              vsClipPlaneDefs += "uniform vec4 u_clipPlaneEquation" + clipPlaneId + ";";
              vsClipPlaneDefs += "varying float v_clipDistance" + clipPlaneId + ";";
              vsClipPlaneInit += "  v_clipDistance" + clipPlaneId + " = dot(ecPosition, u_clipPlaneEquation" + clipPlaneId + ");";
              fsClipPlaneDefs += "varying float v_clipDistance" + clipPlaneId + ";";
              fsClipPlanePass += "  if (v_clipDistance" + clipPlaneId + " < 0.0) discard;";
            }
          }
          var vsLightingDefs = "";
          var vsLightingPass = "";
          if (GLEmulation.lightingEnabled) {
            vsLightingDefs += "attribute vec3 a_normal;";
            vsLightingDefs += "uniform mat3 u_normalMatrix;";
            vsLightingDefs += "uniform vec4 u_lightModelAmbient;";
            vsLightingDefs += "uniform vec4 u_materialAmbient;";
            vsLightingDefs += "uniform vec4 u_materialDiffuse;";
            vsLightingDefs += "uniform vec4 u_materialSpecular;";
            vsLightingDefs += "uniform float u_materialShininess;";
            vsLightingDefs += "uniform vec4 u_materialEmission;";
            vsLightingPass += "  vec3 ecNormal = normalize(u_normalMatrix * a_normal);";
            vsLightingPass += "  v_color.w = u_materialDiffuse.w;";
            vsLightingPass += "  v_color.xyz = u_materialEmission.xyz;";
            vsLightingPass += "  v_color.xyz += u_lightModelAmbient.xyz * u_materialAmbient.xyz;";
            for (var lightId = 0; lightId < GLEMU_MAX_LIGHTS; lightId++) {
              if (GLEmulation.lightEnabled[lightId]) {
                vsLightingDefs += "uniform vec4 u_lightAmbient" + lightId + ";";
                vsLightingDefs += "uniform vec4 u_lightDiffuse" + lightId + ";";
                vsLightingDefs += "uniform vec4 u_lightSpecular" + lightId + ";";
                vsLightingDefs += "uniform vec4 u_lightPosition" + lightId + ";";
                vsLightingPass += "  {";
                vsLightingPass += "    vec3 lightDirection = normalize(u_lightPosition" + lightId + ").xyz;";
                vsLightingPass += "    vec3 halfVector = normalize(lightDirection + vec3(0,0,1));";
                vsLightingPass += "    vec3 ambient = u_lightAmbient" + lightId + ".xyz * u_materialAmbient.xyz;";
                vsLightingPass += "    float diffuseI = max(dot(ecNormal, lightDirection), 0.0);";
                vsLightingPass += "    float specularI = max(dot(ecNormal, halfVector), 0.0);";
                vsLightingPass += "    vec3 diffuse = diffuseI * u_lightDiffuse" + lightId + ".xyz * u_materialDiffuse.xyz;";
                vsLightingPass += "    specularI = (diffuseI > 0.0 && specularI > 0.0) ? exp(u_materialShininess * log(specularI)) : 0.0;";
                vsLightingPass += "    vec3 specular = specularI * u_lightSpecular" + lightId + ".xyz * u_materialSpecular.xyz;";
                vsLightingPass += "    v_color.xyz += ambient + diffuse + specular;";
                vsLightingPass += "  }";
              }
            }
            vsLightingPass += "  v_color = clamp(v_color, 0.0, 1.0);";
          }
          var vsSource = [ "attribute vec4 a_position;", "attribute vec4 a_color;", "varying vec4 v_color;", texUnitAttribList, texUnitVaryingList, (GLEmulation.fogEnabled ? "varying float v_fogFragCoord;" : null), "uniform mat4 u_modelView;", "uniform mat4 u_projection;", vsPointSizeDefs, vsClipPlaneDefs, vsLightingDefs, "void main()", "{", "  vec4 ecPosition = u_modelView * a_position;", // eye-coordinate position
          "  gl_Position = u_projection * ecPosition;", "  v_color = a_color;", vsTexCoordInits, vsFogVaryingInit, vsPointSizeInit, vsClipPlaneInit, vsLightingPass, "}", "" ].join("\n").replace(/\n\n+/g, "\n");
          this.vertexShader = GLctx.createShader(GLctx.VERTEX_SHADER);
          GLctx.shaderSource(this.vertexShader, vsSource);
          GLctx.compileShader(this.vertexShader);
          var fogHeaderIfNeeded = null;
          if (GLEmulation.fogEnabled) {
            fogHeaderIfNeeded = [ "", "varying float v_fogFragCoord; ", "uniform vec4 u_fogColor;      ", "uniform float u_fogEnd;       ", "uniform float u_fogScale;     ", "uniform float u_fogDensity;   ", "float ffog(in float ecDistance) { ", fogFormula, "  fog = clamp(fog, 0.0, 1.0); ", "  return fog;                 ", "}", "" ].join("\n");
          }
          var fogPass = null;
          if (GLEmulation.fogEnabled) {
            fogPass = "gl_FragColor = vec4(mix(u_fogColor.rgb, gl_FragColor.rgb, ffog(v_fogFragCoord)), gl_FragColor.a);\n";
          }
          var fsAlphaTestDefs = "";
          var fsAlphaTestPass = "";
          if (GLEmulation.alphaTestEnabled) {
            fsAlphaTestDefs = "uniform float u_alphaTestRef;";
            switch (GLEmulation.alphaTestFunc) {
             case GL_NEVER:
              fsAlphaTestPass = "discard;";
              break;

             case GL_LESS:
              fsAlphaTestPass = "if (!(gl_FragColor.a < u_alphaTestRef)) { discard; }";
              break;

             case GL_EQUAL:
              fsAlphaTestPass = "if (!(gl_FragColor.a == u_alphaTestRef)) { discard; }";
              break;

             case GL_LEQUAL:
              fsAlphaTestPass = "if (!(gl_FragColor.a <= u_alphaTestRef)) { discard; }";
              break;

             case GL_GREATER:
              fsAlphaTestPass = "if (!(gl_FragColor.a > u_alphaTestRef)) { discard; }";
              break;

             case GL_NOTEQUAL:
              fsAlphaTestPass = "if (!(gl_FragColor.a != u_alphaTestRef)) { discard; }";
              break;

             case GL_GEQUAL:
              fsAlphaTestPass = "if (!(gl_FragColor.a >= u_alphaTestRef)) { discard; }";
              break;

             case GL_ALWAYS:
              fsAlphaTestPass = "";
              break;
            }
          }
          var fsSource = [ "precision mediump float;", texUnitVaryingList, texUnitUniformList, "varying vec4 v_color;", fogHeaderIfNeeded, fsClipPlaneDefs, fsAlphaTestDefs, "void main()", "{", fsClipPlanePass, fsTexEnvPass, fogPass, fsAlphaTestPass, "}", "" ].join("\n").replace(/\n\n+/g, "\n");
          this.fragmentShader = GLctx.createShader(GLctx.FRAGMENT_SHADER);
          GLctx.shaderSource(this.fragmentShader, fsSource);
          GLctx.compileShader(this.fragmentShader);
          this.program = GLctx.createProgram();
          GLctx.attachShader(this.program, this.vertexShader);
          GLctx.attachShader(this.program, this.fragmentShader);
          // As optimization, bind all attributes to prespecified locations, so that the FFP emulation
          // code can submit attributes to any generated FFP shader without having to examine each shader in turn.
          // These prespecified locations are only assumed if GL_FFP_ONLY is specified, since user could also create their
          // own shaders that didn't have attributes in the same locations.
          GLctx.bindAttribLocation(this.program, GL_IMMEDIATE_VERTEX, "a_position");
          GLctx.bindAttribLocation(this.program, GL_IMMEDIATE_COLOR, "a_color");
          GLctx.bindAttribLocation(this.program, GL_IMMEDIATE_NORMAL, "a_normal");
          var maxVertexAttribs = GLctx.getParameter(GLctx.MAX_VERTEX_ATTRIBS);
          for (var i = 0; i < GLImmediate.MAX_TEXTURES && GL_IMMEDIATE_TEXTURE0 + i < maxVertexAttribs; i++) {
            GLctx.bindAttribLocation(this.program, GL_IMMEDIATE_TEXTURE0 + i, "a_texCoord" + i);
            GLctx.bindAttribLocation(this.program, GL_IMMEDIATE_TEXTURE0 + i, aTexCoordPrefix + i);
          }
          GLctx.linkProgram(this.program);
        }
        // Stores an array that remembers which matrix uniforms are up-to-date in this FFP renderer, so they don't need to be resubmitted
        // each time we render with this program.
        this.textureMatrixVersion = [ 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 ];
        this.positionLocation = GLctx.getAttribLocation(this.program, "a_position");
        this.texCoordLocations = [];
        for (var i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
          if (!GLImmediate.enabledClientAttributes[GL_IMMEDIATE_TEXTURE0 + i]) {
            this.texCoordLocations[i] = -1;
            continue;
          }
          if (useCurrProgram) {
            this.texCoordLocations[i] = GLctx.getAttribLocation(this.program, `a_texCoord${i}`);
          } else {
            this.texCoordLocations[i] = GLctx.getAttribLocation(this.program, aTexCoordPrefix + i);
          }
        }
        this.colorLocation = GLctx.getAttribLocation(this.program, "a_color");
        if (!useCurrProgram) {
          // Temporarily switch to the program so we can set our sampler uniforms early.
          var prevBoundProg = GLctx.getParameter(GLctx.CURRENT_PROGRAM);
          GLctx.useProgram(this.program);
          {
            for (var i = 0; i < this.usedTexUnitList.length; i++) {
              var texUnitID = this.usedTexUnitList[i];
              var texSamplerLoc = GLctx.getUniformLocation(this.program, uTexUnitPrefix + texUnitID);
              GLctx.uniform1i(texSamplerLoc, texUnitID);
            }
          }
          // The default color attribute value is not the same as the default for all other attribute streams (0,0,0,1) but (1,1,1,1),
          // so explicitly set it right at start.
          GLctx.vertexAttrib4fv(this.colorLocation, [ 1, 1, 1, 1 ]);
          GLctx.useProgram(prevBoundProg);
        }
        this.textureMatrixLocations = [];
        for (var i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
          this.textureMatrixLocations[i] = GLctx.getUniformLocation(this.program, `u_textureMatrix${i}`);
        }
        this.normalLocation = GLctx.getAttribLocation(this.program, "a_normal");
        this.modelViewLocation = GLctx.getUniformLocation(this.program, "u_modelView");
        this.projectionLocation = GLctx.getUniformLocation(this.program, "u_projection");
        this.normalMatrixLocation = GLctx.getUniformLocation(this.program, "u_normalMatrix");
        this.hasTextures = hasTextures;
        this.hasNormal = GLImmediate.enabledClientAttributes[GL_IMMEDIATE_NORMAL] && GLImmediate.clientAttributes[GL_IMMEDIATE_NORMAL].size > 0 && this.normalLocation >= 0;
        this.hasColor = this.colorLocation >= 0;
        this.floatType = GLctx.FLOAT;
        // minor optimization
        this.fogColorLocation = GLctx.getUniformLocation(this.program, "u_fogColor");
        this.fogEndLocation = GLctx.getUniformLocation(this.program, "u_fogEnd");
        this.fogScaleLocation = GLctx.getUniformLocation(this.program, "u_fogScale");
        this.fogDensityLocation = GLctx.getUniformLocation(this.program, "u_fogDensity");
        this.hasFog = !!(this.fogColorLocation || this.fogEndLocation || this.fogScaleLocation || this.fogDensityLocation);
        this.pointSizeLocation = GLctx.getUniformLocation(this.program, "u_pointSize");
        this.hasClipPlane = false;
        this.clipPlaneEquationLocation = [];
        for (var clipPlaneId = 0; clipPlaneId < GLEMU_MAX_CLIP_PLANES; clipPlaneId++) {
          this.clipPlaneEquationLocation[clipPlaneId] = GLctx.getUniformLocation(this.program, `u_clipPlaneEquation${clipPlaneId}`);
          this.hasClipPlane = (this.hasClipPlane || this.clipPlaneEquationLocation[clipPlaneId]);
        }
        this.hasLighting = GLEmulation.lightingEnabled;
        this.lightModelAmbientLocation = GLctx.getUniformLocation(this.program, "u_lightModelAmbient");
        this.materialAmbientLocation = GLctx.getUniformLocation(this.program, "u_materialAmbient");
        this.materialDiffuseLocation = GLctx.getUniformLocation(this.program, "u_materialDiffuse");
        this.materialSpecularLocation = GLctx.getUniformLocation(this.program, "u_materialSpecular");
        this.materialShininessLocation = GLctx.getUniformLocation(this.program, "u_materialShininess");
        this.materialEmissionLocation = GLctx.getUniformLocation(this.program, "u_materialEmission");
        this.lightAmbientLocation = [];
        this.lightDiffuseLocation = [];
        this.lightSpecularLocation = [];
        this.lightPositionLocation = [];
        for (var lightId = 0; lightId < GLEMU_MAX_LIGHTS; lightId++) {
          this.lightAmbientLocation[lightId] = GLctx.getUniformLocation(this.program, `u_lightAmbient${lightId}`);
          this.lightDiffuseLocation[lightId] = GLctx.getUniformLocation(this.program, `u_lightDiffuse${lightId}`);
          this.lightSpecularLocation[lightId] = GLctx.getUniformLocation(this.program, `u_lightSpecular${lightId}`);
          this.lightPositionLocation[lightId] = GLctx.getUniformLocation(this.program, `u_lightPosition${lightId}`);
        }
        this.hasAlphaTest = GLEmulation.alphaTestEnabled;
        this.alphaTestRefLocation = GLctx.getUniformLocation(this.program, "u_alphaTestRef");
      };
      this.prepare = function() {
        // Calculate the array buffer
        var arrayBuffer;
        if (!GLctx.currentArrayBufferBinding) {
          var start = GLImmediate.firstVertex * GLImmediate.stride;
          var end = GLImmediate.lastVertex * GLImmediate.stride;
          arrayBuffer = GL.getTempVertexBuffer(end);
        } else {
          arrayBuffer = GLctx.currentArrayBufferBinding;
        }
        // If the array buffer is unchanged and the renderer as well, then we can avoid all the work here
        // XXX We use some heuristics here, and this may not work in all cases. Try disabling GL_UNSAFE_OPTS if you
        // have odd glitches
        var lastRenderer = GLImmediate.lastRenderer;
        var canSkip = this == lastRenderer && arrayBuffer == GLImmediate.lastArrayBuffer && (GL.currProgram || this.program) == GLImmediate.lastProgram && GLImmediate.stride == GLImmediate.lastStride && !GLImmediate.matricesModified;
        if (!canSkip && lastRenderer) lastRenderer.cleanup();
        if (!GLctx.currentArrayBufferBinding) {
          // Bind the array buffer and upload data after cleaning up the previous renderer
          if (arrayBuffer != GLImmediate.lastArrayBuffer) {
            GLctx.bindBuffer(GLctx.ARRAY_BUFFER, arrayBuffer);
            GLImmediate.lastArrayBuffer = arrayBuffer;
          }
          webglBufferSubData(GLctx.ARRAY_BUFFER, start, (end - start) >> 2, start >> 2, GLImmediate.vertexData);
        }
        if (canSkip) return;
        GLImmediate.lastRenderer = this;
        GLImmediate.lastProgram = GL.currProgram || this.program;
        GLImmediate.lastStride = GLImmediate.stride;
        GLImmediate.matricesModified = false;
        if (!GL.currProgram) {
          if (GLImmediate.fixedFunctionProgram != this.program) {
            GLctx.useProgram(this.program);
            GLImmediate.fixedFunctionProgram = this.program;
          }
        }
        if (this.modelViewLocation && this.modelViewMatrixVersion != GLImmediate.matrixVersion[0]) {
          this.modelViewMatrixVersion = GLImmediate.matrixVersion[0];
          GLctx.uniformMatrix4fv(this.modelViewLocation, false, GLImmediate.matrix[0]);
          // set normal matrix to the upper 3x3 of the inverse transposed current modelview matrix
          if (GLEmulation.lightEnabled) {
            var tmpMVinv = GLImmediate.matrixLib.mat4.create(GLImmediate.matrix[0]);
            GLImmediate.matrixLib.mat4.inverse(tmpMVinv);
            GLImmediate.matrixLib.mat4.transpose(tmpMVinv);
            GLctx.uniformMatrix3fv(this.normalMatrixLocation, false, GLImmediate.matrixLib.mat4.toMat3(tmpMVinv));
          }
        }
        if (this.projectionLocation && this.projectionMatrixVersion != GLImmediate.matrixVersion[1]) {
          this.projectionMatrixVersion = GLImmediate.matrixVersion[1];
          GLctx.uniformMatrix4fv(this.projectionLocation, false, GLImmediate.matrix[1]);
        }
        var clientAttributes = GLImmediate.clientAttributes;
        var posAttr = clientAttributes[GL_IMMEDIATE_VERTEX];
        GLctx.vertexAttribPointer(this.positionLocation, posAttr.size, posAttr.type, false, GLImmediate.stride, posAttr.offset);
        GLctx.enableVertexAttribArray(this.positionLocation);
        if (this.hasNormal) {
          var normalAttr = clientAttributes[GL_IMMEDIATE_NORMAL];
          GLctx.vertexAttribPointer(this.normalLocation, normalAttr.size, normalAttr.type, true, GLImmediate.stride, normalAttr.offset);
          GLctx.enableVertexAttribArray(this.normalLocation);
        }
        if (this.hasTextures) {
          for (var i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
            var attribLoc = this.texCoordLocations[i];
            if (attribLoc === undefined || attribLoc < 0) continue;
            var texAttr = clientAttributes[GL_IMMEDIATE_TEXTURE0 + i];
            if (texAttr.size) {
              GLctx.vertexAttribPointer(attribLoc, texAttr.size, texAttr.type, false, GLImmediate.stride, texAttr.offset);
              GLctx.enableVertexAttribArray(attribLoc);
            } else {
              // These two might be dangerous, but let's try them.
              GLctx.vertexAttrib4f(attribLoc, 0, 0, 0, 1);
              GLctx.disableVertexAttribArray(attribLoc);
            }
            var t = 2 + i;
            if (this.textureMatrixLocations[i] && this.textureMatrixVersion[t] != GLImmediate.matrixVersion[t]) {
              // XXX might we need this even without the condition we are currently in?
              this.textureMatrixVersion[t] = GLImmediate.matrixVersion[t];
              GLctx.uniformMatrix4fv(this.textureMatrixLocations[i], false, GLImmediate.matrix[t]);
            }
          }
        }
        if (GLImmediate.enabledClientAttributes[GL_IMMEDIATE_COLOR]) {
          var colorAttr = clientAttributes[GL_IMMEDIATE_COLOR];
          GLctx.vertexAttribPointer(this.colorLocation, colorAttr.size, colorAttr.type, true, GLImmediate.stride, colorAttr.offset);
          GLctx.enableVertexAttribArray(this.colorLocation);
        } else if (this.hasColor) {
          GLctx.disableVertexAttribArray(this.colorLocation);
          GLctx.vertexAttrib4fv(this.colorLocation, GLImmediate.clientColor);
        }
        if (this.hasFog) {
          if (this.fogColorLocation) GLctx.uniform4fv(this.fogColorLocation, GLEmulation.fogColor);
          if (this.fogEndLocation) GLctx.uniform1f(this.fogEndLocation, GLEmulation.fogEnd);
          if (this.fogScaleLocation) GLctx.uniform1f(this.fogScaleLocation, 1 / (GLEmulation.fogEnd - GLEmulation.fogStart));
          if (this.fogDensityLocation) GLctx.uniform1f(this.fogDensityLocation, GLEmulation.fogDensity);
        }
        if (this.hasClipPlane) {
          for (var clipPlaneId = 0; clipPlaneId < GLEMU_MAX_CLIP_PLANES; clipPlaneId++) {
            if (this.clipPlaneEquationLocation[clipPlaneId]) GLctx.uniform4fv(this.clipPlaneEquationLocation[clipPlaneId], GLEmulation.clipPlaneEquation[clipPlaneId]);
          }
        }
        if (this.hasLighting) {
          if (this.lightModelAmbientLocation) GLctx.uniform4fv(this.lightModelAmbientLocation, GLEmulation.lightModelAmbient);
          if (this.materialAmbientLocation) GLctx.uniform4fv(this.materialAmbientLocation, GLEmulation.materialAmbient);
          if (this.materialDiffuseLocation) GLctx.uniform4fv(this.materialDiffuseLocation, GLEmulation.materialDiffuse);
          if (this.materialSpecularLocation) GLctx.uniform4fv(this.materialSpecularLocation, GLEmulation.materialSpecular);
          if (this.materialShininessLocation) GLctx.uniform1f(this.materialShininessLocation, GLEmulation.materialShininess);
          if (this.materialEmissionLocation) GLctx.uniform4fv(this.materialEmissionLocation, GLEmulation.materialEmission);
          for (var lightId = 0; lightId < GLEMU_MAX_LIGHTS; lightId++) {
            if (this.lightAmbientLocation[lightId]) GLctx.uniform4fv(this.lightAmbientLocation[lightId], GLEmulation.lightAmbient[lightId]);
            if (this.lightDiffuseLocation[lightId]) GLctx.uniform4fv(this.lightDiffuseLocation[lightId], GLEmulation.lightDiffuse[lightId]);
            if (this.lightSpecularLocation[lightId]) GLctx.uniform4fv(this.lightSpecularLocation[lightId], GLEmulation.lightSpecular[lightId]);
            if (this.lightPositionLocation[lightId]) GLctx.uniform4fv(this.lightPositionLocation[lightId], GLEmulation.lightPosition[lightId]);
          }
        }
        if (this.hasAlphaTest) {
          if (this.alphaTestRefLocation) GLctx.uniform1f(this.alphaTestRefLocation, GLEmulation.alphaTestRef);
        }
        if (GLImmediate.mode == GLctx.POINTS) {
          if (this.pointSizeLocation) {
            GLctx.uniform1f(this.pointSizeLocation, GLEmulation.pointSize);
          }
        }
      };
      this.cleanup = function() {
        GLctx.disableVertexAttribArray(this.positionLocation);
        if (this.hasTextures) {
          for (var i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
            if (GLImmediate.enabledClientAttributes[GL_IMMEDIATE_TEXTURE0 + i] && this.texCoordLocations[i] >= 0) {
              GLctx.disableVertexAttribArray(this.texCoordLocations[i]);
            }
          }
        }
        if (this.hasColor) {
          GLctx.disableVertexAttribArray(this.colorLocation);
        }
        if (this.hasNormal) {
          GLctx.disableVertexAttribArray(this.normalLocation);
        }
        if (!GL.currProgram) {
          GLctx.useProgram(null);
          GLImmediate.fixedFunctionProgram = 0;
        }
        if (!GLctx.currentArrayBufferBinding) {
          GLctx.bindBuffer(GLctx.ARRAY_BUFFER, null);
          GLImmediate.lastArrayBuffer = null;
        }
        GLImmediate.lastRenderer = null;
        GLImmediate.lastProgram = null;
        GLImmediate.matricesModified = true;
      };
      this.init();
    }
    return new Renderer;
  },
  setupFuncs() {
    // TexEnv stuff needs to be prepared early, so do it here.
    // init() is too late for -O2, since it freezes the GL functions
    // by that point.
    GLImmediate.MapTreeLib = GLImmediate.spawnMapTreeLib();
    GLImmediate.spawnMapTreeLib = null;
    GLImmediate.TexEnvJIT = GLImmediate.spawnTexEnvJIT();
    GLImmediate.spawnTexEnvJIT = null;
    GLImmediate.setupHooks();
  },
  setupHooks() {
    if (!GLEmulation.hasRunInit) {
      GLEmulation.init();
    }
    var glActiveTexture = _glActiveTexture;
    _glActiveTexture = _emscripten_glActiveTexture = texture => {
      GLImmediate.TexEnvJIT.hook_activeTexture(texture);
      glActiveTexture(texture);
    };
    var glEnable = _glEnable;
    _glEnable = _emscripten_glEnable = cap => {
      GLImmediate.TexEnvJIT.hook_enable(cap);
      glEnable(cap);
    };
    var glDisable = _glDisable;
    _glDisable = _emscripten_glDisable = cap => {
      GLImmediate.TexEnvJIT.hook_disable(cap);
      glDisable(cap);
    };
    _glTexEnvf = _emscripten_glTexEnvf = (target, pname, param) => {
      GLImmediate.TexEnvJIT.hook_texEnvf(target, pname, param);
    };
    _glTexEnvi = _emscripten_glTexEnvi = (target, pname, param) => {
      GLImmediate.TexEnvJIT.hook_texEnvi(target, pname, param);
    };
    _glTexEnvfv = _emscripten_glTexEnvfv = (target, pname, param) => {
      GLImmediate.TexEnvJIT.hook_texEnvfv(target, pname, param);
    };
    _glGetTexEnviv = (target, pname, param) => {
      GLImmediate.TexEnvJIT.hook_getTexEnviv(target, pname, param);
    };
    _glGetTexEnvfv = (target, pname, param) => {
      GLImmediate.TexEnvJIT.hook_getTexEnvfv(target, pname, param);
    };
    var glGetIntegerv = _glGetIntegerv;
    _glGetIntegerv = _emscripten_glGetIntegerv = (pname, params) => {
      switch (pname) {
       case GL_CURRENT_PROGRAM:
        {
          // Just query directly so we're working with WebGL objects.
          var cur = GLctx.getParameter(GLctx.CURRENT_PROGRAM);
          if (cur == GLImmediate.fixedFunctionProgram) {
            // Pretend we're not using a program.
            (growMemViews(), HEAP32)[((params) >> 2)] = 0;
            return;
          }
          break;
        }
      }
      glGetIntegerv(pname, params);
    };
  },
  init() {
    err("WARNING: using emscripten GL immediate mode emulation. This is very limited in what it supports");
    if (!Browser.useWebGL) return;
    // a 2D canvas may be currently used TODO: make sure we are actually called in that case
    // User can override the maximum number of texture units that we emulate. Using fewer texture units increases runtime performance
    // slightly, so it is advantageous to choose as small value as needed.
    // Limit to a maximum of 28 to not overflow the state bits used for renderer caching (31 bits = 3 attributes + 28 texture units).
    var maxTextureUnits = GLctx.getParameter(GLctx.MAX_TEXTURE_IMAGE_UNITS);
    GLImmediate.MAX_TEXTURES = Math.min(maxTextureUnits, 28);
    GLImmediate.TexEnvJIT.init(GLctx, GLImmediate.MAX_TEXTURES);
    GLImmediate.NUM_ATTRIBUTES = 3 + GLImmediate.MAX_TEXTURES;
    GLImmediate.clientAttributes = [];
    GLEmulation.enabledClientAttribIndices = [];
    for (var i = 0; i < GLImmediate.NUM_ATTRIBUTES; i++) {
      GLImmediate.clientAttributes.push({});
      GLEmulation.enabledClientAttribIndices.push(false);
    }
    // Initialize matrix library
    // When user sets a matrix, increment a 'version number' on the new data, and when rendering, submit
    // the matrices to the shader program only if they have an old version of the data.
    GLImmediate.matrix = [];
    GLImmediate.matrixStack = [];
    GLImmediate.matrixVersion = [];
    for (var i = 0; i < 2 + GLImmediate.MAX_TEXTURES; i++) {
      // Modelview, Projection, plus one matrix for each texture coordinate.
      GLImmediate.matrixStack.push([]);
      GLImmediate.matrixVersion.push(0);
      GLImmediate.matrix.push(GLImmediate.matrixLib.mat4.create());
      GLImmediate.matrixLib.mat4.identity(GLImmediate.matrix[i]);
    }
    // Renderer cache
    GLImmediate.rendererCache = GLImmediate.MapTreeLib.create();
    // Buffers for data
    GLImmediate.tempData = new Float32Array(GL_MAX_TEMP_BUFFER_SIZE >> 2);
    GLImmediate.vertexDataU8 = new Uint8Array(GLImmediate.tempData.buffer);
    GL.generateTempBuffers(true, GL.currentContext);
    GLImmediate.clientColor = new Float32Array([ 1, 1, 1, 1 ]);
  },
  prepareClientAttributes(count, beginEnd) {
    // If no client attributes were modified since we were last called, do
    // nothing. Note that this does not work for glBegin/End, where we
    // generate renderer components dynamically and then disable them
    // ourselves, but it does help with glDrawElements/Arrays.
    if (!GLImmediate.modifiedClientAttributes) {
      GLImmediate.vertexCounter = (GLImmediate.stride * count) / 4;
      // XXX assuming float
      return;
    }
    GLImmediate.modifiedClientAttributes = false;
    // The role of prepareClientAttributes is to examine the set of
    // client-side vertex attribute buffers that user code has submitted, and
    // to prepare them to be uploaded to a VBO in GPU memory (since WebGL does
    // not support client-side rendering, i.e. rendering from vertex data in
    // CPU memory). User can submit vertex data generally in three different
    // configurations:
    // 1. Fully planar: all attributes are in their own separate
    //                  tightly-packed arrays in CPU memory.
    // 2. Fully interleaved: all attributes share a single array where data is
    //                       interleaved something like (pos,uv,normal),
    //                       (pos,uv,normal), ...
    // 3. Complex hybrid: Multiple separate arrays that either are sparsely
    //                    strided, and/or partially interleaves vertex
    //                    attributes.
    // For simplicity, we support the case (2) as the fast case. For (1) and
    // (3), we do a memory copy of the vertex data here to prepare a
    // relayouted buffer that is of the structure in case (2). The reason
    // for this is that it allows the emulation code to get away with using
    // just one VBO buffer for rendering, and not have to maintain multiple
    // ones. Therefore cases (1) and (3) will be very slow, and case (2) is
    // fast.
    // Detect which case we are in by using a quick heuristic by examining the
    // strides of the buffers. If all the buffers have identical stride, we
    // assume we have case (2), otherwise we have something more complex.
    var clientStartPointer = POINTER_MAX;
    var bytes = 0;
    // Total number of bytes taken up by a single vertex.
    var minStride = POINTER_MAX;
    var maxStride = 0;
    var attributes = GLImmediate.liveClientAttributes;
    attributes.length = 0;
    for (var i = 0; i < 3 + GLImmediate.MAX_TEXTURES; i++) {
      if (GLImmediate.enabledClientAttributes[i]) {
        var attr = GLImmediate.clientAttributes[i];
        attributes.push(attr);
        clientStartPointer = Math.min(clientStartPointer, attr.pointer);
        attr.sizeBytes = attr.size * GL.byteSizeByType[attr.type - GL.byteSizeByTypeRoot];
        bytes += attr.sizeBytes;
        minStride = Math.min(minStride, attr.stride);
        maxStride = Math.max(maxStride, attr.stride);
      }
    }
    if ((minStride != maxStride || maxStride < bytes) && !beginEnd) {
      // We are in cases (1) or (3): slow path, shuffle the data around into a
      // single interleaved vertex buffer.
      // The immediate-mode glBegin()/glEnd() vertex submission gets
      // automatically generated in appropriate layout, so never need to come
      // down this path if that was used.
      GLImmediate.restrideBuffer ||= _malloc(GL_MAX_TEMP_BUFFER_SIZE);
      var start = GLImmediate.restrideBuffer;
      bytes = 0;
      // calculate restrided offsets and total size
      for (var attr of attributes) {
        var size = attr.sizeBytes;
        if (size % 4 != 0) size += 4 - (size % 4);
        // align everything
        attr.offset = bytes;
        bytes += size;
      }
      // copy out the data (we need to know the stride for that, and define attr.pointer)
      for (var attr of attributes) {
        var srcStride = Math.max(attr.sizeBytes, attr.stride);
        if ((srcStride & 3) == 0 && (attr.sizeBytes & 3) == 0) {
          for (var j = 0; j < count; j++) {
            for (var k = 0; k < attr.sizeBytes; k += 4) {
              // copy in chunks of 4 bytes, our alignment makes this possible
              var val = (growMemViews(), HEAP32)[(((attr.pointer) + (j * srcStride + k)) >> 2)];
              (growMemViews(), HEAP32)[(((start + attr.offset) + (bytes * j + k)) >> 2)] = val;
            }
          }
        } else {
          for (var j = 0; j < count; j++) {
            for (var k = 0; k < attr.sizeBytes; k++) {
              // source data was not aligned to multiples of 4, must copy byte by byte.
              (growMemViews(), HEAP8)[start + attr.offset + bytes * j + k] = (growMemViews(), 
              HEAP8)[attr.pointer + j * srcStride + k];
            }
          }
        }
        attr.pointer = start + attr.offset;
      }
      GLImmediate.stride = bytes;
      GLImmediate.vertexPointer = start;
    } else {
      // case (2): fast path, all data is interleaved to a single vertex array so we can get away with a single VBO upload.
      if (GLctx.currentArrayBufferBinding) {
        GLImmediate.vertexPointer = 0;
      } else {
        GLImmediate.vertexPointer = clientStartPointer;
      }
      for (var attr of attributes) {
        attr.offset = attr.pointer - GLImmediate.vertexPointer;
      }
      GLImmediate.stride = Math.max(maxStride, bytes);
    }
    if (!beginEnd) {
      GLImmediate.vertexCounter = (GLImmediate.stride * count) / 4;
    }
  },
  flush(numProvidedIndexes = undefined, startIndex = 0, ptr = 0) {
    var renderer = GLImmediate.getRenderer();
    // Generate index data in a format suitable for GLES 2.0/WebGL
    var numVertices = 4 * GLImmediate.vertexCounter / GLImmediate.stride;
    if (!numVertices) return;
    var emulatedElementArrayBuffer = false;
    var numIndexes = 0;
    if (numProvidedIndexes) {
      numIndexes = numProvidedIndexes;
      if (!GLctx.currentArrayBufferBinding && GLImmediate.firstVertex > GLImmediate.lastVertex) {
        // Figure out the first and last vertex from the index data
        for (var i = 0; i < numProvidedIndexes; i++) {
          var currIndex = (growMemViews(), HEAPU16)[(((ptr) + (i * 2)) >> 1)];
          GLImmediate.firstVertex = Math.min(GLImmediate.firstVertex, currIndex);
          GLImmediate.lastVertex = Math.max(GLImmediate.lastVertex, currIndex + 1);
        }
      }
      if (!GLctx.currentElementArrayBufferBinding) {
        // If no element array buffer is bound, then indices is a literal pointer to clientside data
        var byteSize = numProvidedIndexes << 1;
        var indexBuffer = GL.getTempIndexBuffer(byteSize);
        GLctx.bindBuffer(GLctx.ELEMENT_ARRAY_BUFFER, indexBuffer);
        webglBufferSubData(GLctx.ELEMENT_ARRAY_BUFFER, 0, byteSize, ptr);
        ptr = 0;
        emulatedElementArrayBuffer = true;
      }
    } else if (GLImmediate.mode > GL_TRIANGLE_FAN) {
      // above GL_TRIANGLE_FAN are the non-GL ES modes
      if (GLImmediate.mode != GL_QUADS) abort("unsupported immediate mode " + GLImmediate.mode);
      // GLImmediate.firstVertex is the first vertex we want. Quad indexes are
      // in the pattern 0 1 2, 0 2 3, 4 5 6, 4 6 7, so we need to look at
      // index firstVertex * 1.5 to see it.  Then since indexes are 2 bytes
      // each, that means 3
      ptr = GLImmediate.firstVertex * 3;
      var numQuads = numVertices / 4;
      numIndexes = numQuads * 6;
      // 0 1 2, 0 2 3 pattern
      GLctx.bindBuffer(GLctx.ELEMENT_ARRAY_BUFFER, GL.currentContext.tempQuadIndexBuffer);
      emulatedElementArrayBuffer = true;
      GLImmediate.mode = GLctx.TRIANGLES;
    }
    renderer.prepare();
    if (numIndexes) {
      GLctx.drawElements(GLImmediate.mode, numIndexes, GLctx.UNSIGNED_SHORT, ptr);
    } else {
      GLctx.drawArrays(GLImmediate.mode, startIndex, numVertices);
    }
    if (emulatedElementArrayBuffer) {
      GLctx.bindBuffer(GLctx.ELEMENT_ARRAY_BUFFER, GL.buffers[GLctx.currentElementArrayBufferBinding] || null);
    }
  }
};

GLImmediate.matrixLib = ((() => {
  /**
 * @fileoverview gl-matrix - High performance matrix and vector operations for WebGL
 * @author Brandon Jones
 * @version 1.2.4
 */ // Modified for emscripten:
  // - Global scoping etc.
  // - Disabled some non-closure-compatible javadoc comments.
  /*
 * Copyright (c) 2011 Brandon Jones
 *
 * This software is provided 'as-is', without any express or implied
 * warranty. In no event will the authors be held liable for any damages
 * arising from the use of this software.
 *
 * Permission is granted to anyone to use this software for any purpose,
 * including commercial applications, and to alter it and redistribute it
 * freely, subject to the following restrictions:
 *
 *    1. The origin of this software must not be misrepresented; you must not
 *    claim that you wrote the original software. If you use this software
 *    in a product, an acknowledgment in the product documentation would be
 *    appreciated but is not required.
 *
 *    2. Altered source versions must be plainly marked as such, and must not
 *    be misrepresented as being the original software.
 *
 *    3. This notice may not be removed or altered from any source
 *    distribution.
 */ /**
 * @class 3 Dimensional Vector
 * @name vec3
 */ var vec3 = {};
  /**
 * @class 3x3 Matrix
 * @name mat3
 */ var mat3 = {};
  /**
 * @class 4x4 Matrix
 * @name mat4
 */ var mat4 = {};
  /**
 * @class Quaternion
 * @name quat4
 */ var quat4 = {};
  var MatrixArray = Float32Array;
  /*
 * vec3
 */ /**
 * Creates a new instance of a vec3 using the default array type
 * Any javascript array-like objects containing at least 3 numeric elements can serve as a vec3
 *
 * _param {vec3} [vec] vec3 containing values to initialize with
 *
 * _returns {vec3} New vec3
 */ vec3.create = function(vec) {
    var dest = new MatrixArray(3);
    if (vec) {
      dest[0] = vec[0];
      dest[1] = vec[1];
      dest[2] = vec[2];
    } else {
      dest[0] = dest[1] = dest[2] = 0;
    }
    return dest;
  };
  /**
 * Copies the values of one vec3 to another
 *
 * _param {vec3} vec vec3 containing values to copy
 * _param {vec3} dest vec3 receiving copied values
 *
 * _returns {vec3} dest
 */ vec3.set = function(vec, dest) {
    dest[0] = vec[0];
    dest[1] = vec[1];
    dest[2] = vec[2];
    return dest;
  };
  /**
 * Performs a vector addition
 *
 * _param {vec3} vec First operand
 * _param {vec3} vec2 Second operand
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.add = function(vec, vec2, dest) {
    if (!dest || vec === dest) {
      vec[0] += vec2[0];
      vec[1] += vec2[1];
      vec[2] += vec2[2];
      return vec;
    }
    dest[0] = vec[0] + vec2[0];
    dest[1] = vec[1] + vec2[1];
    dest[2] = vec[2] + vec2[2];
    return dest;
  };
  /**
 * Performs a vector subtraction
 *
 * _param {vec3} vec First operand
 * _param {vec3} vec2 Second operand
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.subtract = function(vec, vec2, dest) {
    if (!dest || vec === dest) {
      vec[0] -= vec2[0];
      vec[1] -= vec2[1];
      vec[2] -= vec2[2];
      return vec;
    }
    dest[0] = vec[0] - vec2[0];
    dest[1] = vec[1] - vec2[1];
    dest[2] = vec[2] - vec2[2];
    return dest;
  };
  /**
 * Performs a vector multiplication
 *
 * _param {vec3} vec First operand
 * _param {vec3} vec2 Second operand
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.multiply = function(vec, vec2, dest) {
    if (!dest || vec === dest) {
      vec[0] *= vec2[0];
      vec[1] *= vec2[1];
      vec[2] *= vec2[2];
      return vec;
    }
    dest[0] = vec[0] * vec2[0];
    dest[1] = vec[1] * vec2[1];
    dest[2] = vec[2] * vec2[2];
    return dest;
  };
  /**
 * Negates the components of a vec3
 *
 * _param {vec3} vec vec3 to negate
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.negate = function(vec, dest) {
    if (!dest) {
      dest = vec;
    }
    dest[0] = -vec[0];
    dest[1] = -vec[1];
    dest[2] = -vec[2];
    return dest;
  };
  /**
 * Multiplies the components of a vec3 by a scalar value
 *
 * _param {vec3} vec vec3 to scale
 * _param {number} val Value to scale by
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.scale = function(vec, val, dest) {
    if (!dest || vec === dest) {
      vec[0] *= val;
      vec[1] *= val;
      vec[2] *= val;
      return vec;
    }
    dest[0] = vec[0] * val;
    dest[1] = vec[1] * val;
    dest[2] = vec[2] * val;
    return dest;
  };
  /**
 * Generates a unit vector of the same direction as the provided vec3
 * If vector length is 0, returns [0, 0, 0]
 *
 * _param {vec3} vec vec3 to normalize
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.normalize = function(vec, dest) {
    if (!dest) {
      dest = vec;
    }
    var x = vec[0], y = vec[1], z = vec[2], len = Math.sqrt(x * x + y * y + z * z);
    if (!len) {
      dest[0] = 0;
      dest[1] = 0;
      dest[2] = 0;
      return dest;
    } else if (len === 1) {
      dest[0] = x;
      dest[1] = y;
      dest[2] = z;
      return dest;
    }
    len = 1 / len;
    dest[0] = x * len;
    dest[1] = y * len;
    dest[2] = z * len;
    return dest;
  };
  /**
 * Generates the cross product of two vec3s
 *
 * _param {vec3} vec First operand
 * _param {vec3} vec2 Second operand
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.cross = function(vec, vec2, dest) {
    if (!dest) {
      dest = vec;
    }
    var x = vec[0], y = vec[1], z = vec[2], x2 = vec2[0], y2 = vec2[1], z2 = vec2[2];
    dest[0] = y * z2 - z * y2;
    dest[1] = z * x2 - x * z2;
    dest[2] = x * y2 - y * x2;
    return dest;
  };
  /**
 * Calculates the length of a vec3
 *
 * _param {vec3} vec vec3 to calculate length of
 *
 * _returns {number} Length of vec
 */ vec3.length = function(vec) {
    var x = vec[0], y = vec[1], z = vec[2];
    return Math.sqrt(x * x + y * y + z * z);
  };
  /**
 * Calculates the dot product of two vec3s
 *
 * _param {vec3} vec First operand
 * _param {vec3} vec2 Second operand
 *
 * _returns {number} Dot product of vec and vec2
 */ vec3.dot = function(vec, vec2) {
    return vec[0] * vec2[0] + vec[1] * vec2[1] + vec[2] * vec2[2];
  };
  /**
 * Generates a unit vector pointing from one vector to another
 *
 * _param {vec3} vec Origin vec3
 * _param {vec3} vec2 vec3 to point to
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.direction = function(vec, vec2, dest) {
    if (!dest) {
      dest = vec;
    }
    var x = vec[0] - vec2[0], y = vec[1] - vec2[1], z = vec[2] - vec2[2], len = Math.sqrt(x * x + y * y + z * z);
    if (!len) {
      dest[0] = 0;
      dest[1] = 0;
      dest[2] = 0;
      return dest;
    }
    len = 1 / len;
    dest[0] = x * len;
    dest[1] = y * len;
    dest[2] = z * len;
    return dest;
  };
  /**
 * Performs a linear interpolation between two vec3
 *
 * _param {vec3} vec First vector
 * _param {vec3} vec2 Second vector
 * _param {number} lerp Interpolation amount between the two inputs
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.lerp = function(vec, vec2, lerp, dest) {
    if (!dest) {
      dest = vec;
    }
    dest[0] = vec[0] + lerp * (vec2[0] - vec[0]);
    dest[1] = vec[1] + lerp * (vec2[1] - vec[1]);
    dest[2] = vec[2] + lerp * (vec2[2] - vec[2]);
    return dest;
  };
  /**
 * Calculates the euclidean distance between two vec3
 *
 * Params:
 * _param {vec3} vec First vector
 * _param {vec3} vec2 Second vector
 *
 * _returns {number} Distance between vec and vec2
 */ vec3.dist = function(vec, vec2) {
    var x = vec2[0] - vec[0], y = vec2[1] - vec[1], z = vec2[2] - vec[2];
    return Math.sqrt(x * x + y * y + z * z);
  };
  /**
 * Projects the specified vec3 from screen space into object space
 * Based on the <a href="http://webcvs.freedesktop.org/mesa/Mesa/src/glu/mesa/project.c?revision=1.4&view=markup">Mesa gluUnProject implementation</a>
 *
 * _param {vec3} vec Screen-space vector to project
 * _param {mat4} view View matrix
 * _param {mat4} proj Projection matrix
 * _param {vec4} viewport Viewport as given to gl.viewport [x, y, width, height]
 * _param {vec3} [dest] vec3 receiving unprojected result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ vec3.unproject = function(vec, view, proj, viewport, dest) {
    if (!dest) {
      dest = vec;
    }
    var m = mat4.create();
    var v = new MatrixArray(4);
    v[0] = (vec[0] - viewport[0]) * 2 / viewport[2] - 1;
    v[1] = (vec[1] - viewport[1]) * 2 / viewport[3] - 1;
    v[2] = 2 * vec[2] - 1;
    v[3] = 1;
    mat4.multiply(proj, view, m);
    if (!mat4.inverse(m)) {
      return null;
    }
    mat4.multiplyVec4(m, v);
    if (v[3] === 0) {
      return null;
    }
    dest[0] = v[0] / v[3];
    dest[1] = v[1] / v[3];
    dest[2] = v[2] / v[3];
    return dest;
  };
  /**
 * Returns a string representation of a vector
 *
 * _param {vec3} vec Vector to represent as a string
 *
 * _returns {string} String representation of vec
 */ vec3.str = function(vec) {
    return "[" + vec[0] + ", " + vec[1] + ", " + vec[2] + "]";
  };
  /*
 * mat3
 */ /**
 * Creates a new instance of a mat3 using the default array type
 * Any javascript array-like object containing at least 9 numeric elements can serve as a mat3
 *
 * _param {mat3} [mat] mat3 containing values to initialize with
 *
 * _returns {mat3} New mat3
 *
 * @param {Object=} mat
 */ mat3.create = function(mat) {
    var dest = new MatrixArray(9);
    if (mat) {
      dest[0] = mat[0];
      dest[1] = mat[1];
      dest[2] = mat[2];
      dest[3] = mat[3];
      dest[4] = mat[4];
      dest[5] = mat[5];
      dest[6] = mat[6];
      dest[7] = mat[7];
      dest[8] = mat[8];
    }
    return dest;
  };
  /**
 * Copies the values of one mat3 to another
 *
 * _param {mat3} mat mat3 containing values to copy
 * _param {mat3} dest mat3 receiving copied values
 *
 * _returns {mat3} dest
 */ mat3.set = function(mat, dest) {
    dest[0] = mat[0];
    dest[1] = mat[1];
    dest[2] = mat[2];
    dest[3] = mat[3];
    dest[4] = mat[4];
    dest[5] = mat[5];
    dest[6] = mat[6];
    dest[7] = mat[7];
    dest[8] = mat[8];
    return dest;
  };
  /**
 * Sets a mat3 to an identity matrix
 *
 * _param {mat3} dest mat3 to set
 *
 * _returns dest if specified, otherwise a new mat3
 */ mat3.identity = function(dest) {
    if (!dest) {
      dest = mat3.create();
    }
    dest[0] = 1;
    dest[1] = 0;
    dest[2] = 0;
    dest[3] = 0;
    dest[4] = 1;
    dest[5] = 0;
    dest[6] = 0;
    dest[7] = 0;
    dest[8] = 1;
    return dest;
  };
  /**
 * Transposes a mat3 (flips the values over the diagonal)
 *
 * Params:
 * _param {mat3} mat mat3 to transpose
 * _param {mat3} [dest] mat3 receiving transposed values. If not specified result is written to mat
 */ mat3.transpose = function(mat, dest) {
    // If we are transposing ourselves we can skip a few steps but have to cache some values
    if (!dest || mat === dest) {
      var a01 = mat[1], a02 = mat[2], a12 = mat[5];
      mat[1] = mat[3];
      mat[2] = mat[6];
      mat[3] = a01;
      mat[5] = mat[7];
      mat[6] = a02;
      mat[7] = a12;
      return mat;
    }
    dest[0] = mat[0];
    dest[1] = mat[3];
    dest[2] = mat[6];
    dest[3] = mat[1];
    dest[4] = mat[4];
    dest[5] = mat[7];
    dest[6] = mat[2];
    dest[7] = mat[5];
    dest[8] = mat[8];
    return dest;
  };
  /**
 * Copies the elements of a mat3 into the upper 3x3 elements of a mat4
 *
 * _param {mat3} mat mat3 containing values to copy
 * _param {mat4} [dest] mat4 receiving copied values
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ mat3.toMat4 = function(mat, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    dest[15] = 1;
    dest[14] = 0;
    dest[13] = 0;
    dest[12] = 0;
    dest[11] = 0;
    dest[10] = mat[8];
    dest[9] = mat[7];
    dest[8] = mat[6];
    dest[7] = 0;
    dest[6] = mat[5];
    dest[5] = mat[4];
    dest[4] = mat[3];
    dest[3] = 0;
    dest[2] = mat[2];
    dest[1] = mat[1];
    dest[0] = mat[0];
    return dest;
  };
  /**
 * Returns a string representation of a mat3
 *
 * _param {mat3} mat mat3 to represent as a string
 *
 * _param {string} String representation of mat
 */ mat3.str = function(mat) {
    return "[" + mat[0] + ", " + mat[1] + ", " + mat[2] + ", " + mat[3] + ", " + mat[4] + ", " + mat[5] + ", " + mat[6] + ", " + mat[7] + ", " + mat[8] + "]";
  };
  /*
 * mat4
 */ /**
 * Creates a new instance of a mat4 using the default array type
 * Any javascript array-like object containing at least 16 numeric elements can serve as a mat4
 *
 * _param {mat4} [mat] mat4 containing values to initialize with
 *
 * _returns {mat4} New mat4
 *
 * @param {Object=} mat
 */ mat4.create = function(mat) {
    var dest = new MatrixArray(16);
    if (mat) {
      dest[0] = mat[0];
      dest[1] = mat[1];
      dest[2] = mat[2];
      dest[3] = mat[3];
      dest[4] = mat[4];
      dest[5] = mat[5];
      dest[6] = mat[6];
      dest[7] = mat[7];
      dest[8] = mat[8];
      dest[9] = mat[9];
      dest[10] = mat[10];
      dest[11] = mat[11];
      dest[12] = mat[12];
      dest[13] = mat[13];
      dest[14] = mat[14];
      dest[15] = mat[15];
    }
    return dest;
  };
  /**
 * Copies the values of one mat4 to another
 *
 * _param {mat4} mat mat4 containing values to copy
 * _param {mat4} dest mat4 receiving copied values
 *
 * _returns {mat4} dest
 */ mat4.set = function(mat, dest) {
    dest[0] = mat[0];
    dest[1] = mat[1];
    dest[2] = mat[2];
    dest[3] = mat[3];
    dest[4] = mat[4];
    dest[5] = mat[5];
    dest[6] = mat[6];
    dest[7] = mat[7];
    dest[8] = mat[8];
    dest[9] = mat[9];
    dest[10] = mat[10];
    dest[11] = mat[11];
    dest[12] = mat[12];
    dest[13] = mat[13];
    dest[14] = mat[14];
    dest[15] = mat[15];
    return dest;
  };
  /**
 * Sets a mat4 to an identity matrix
 *
 * _param {mat4} dest mat4 to set
 *
 * _returns {mat4} dest
 */ mat4.identity = function(dest) {
    if (!dest) {
      dest = mat4.create();
    }
    dest[0] = 1;
    dest[1] = 0;
    dest[2] = 0;
    dest[3] = 0;
    dest[4] = 0;
    dest[5] = 1;
    dest[6] = 0;
    dest[7] = 0;
    dest[8] = 0;
    dest[9] = 0;
    dest[10] = 1;
    dest[11] = 0;
    dest[12] = 0;
    dest[13] = 0;
    dest[14] = 0;
    dest[15] = 1;
    return dest;
  };
  /**
 * Transposes a mat4 (flips the values over the diagonal)
 *
 * _param {mat4} mat mat4 to transpose
 * _param {mat4} [dest] mat4 receiving transposed values. If not specified result is written to mat
 */ mat4.transpose = function(mat, dest) {
    // If we are transposing ourselves we can skip a few steps but have to cache some values
    if (!dest || mat === dest) {
      var a01 = mat[1], a02 = mat[2], a03 = mat[3], a12 = mat[6], a13 = mat[7], a23 = mat[11];
      mat[1] = mat[4];
      mat[2] = mat[8];
      mat[3] = mat[12];
      mat[4] = a01;
      mat[6] = mat[9];
      mat[7] = mat[13];
      mat[8] = a02;
      mat[9] = a12;
      mat[11] = mat[14];
      mat[12] = a03;
      mat[13] = a13;
      mat[14] = a23;
      return mat;
    }
    dest[0] = mat[0];
    dest[1] = mat[4];
    dest[2] = mat[8];
    dest[3] = mat[12];
    dest[4] = mat[1];
    dest[5] = mat[5];
    dest[6] = mat[9];
    dest[7] = mat[13];
    dest[8] = mat[2];
    dest[9] = mat[6];
    dest[10] = mat[10];
    dest[11] = mat[14];
    dest[12] = mat[3];
    dest[13] = mat[7];
    dest[14] = mat[11];
    dest[15] = mat[15];
    return dest;
  };
  /**
 * Calculates the determinant of a mat4
 *
 * _param {mat4} mat mat4 to calculate determinant of
 *
 * _returns {number} determinant of mat
 */ mat4.determinant = function(mat) {
    // Cache the matrix values (makes for huge speed increases!)
    var a00 = mat[0], a01 = mat[1], a02 = mat[2], a03 = mat[3], a10 = mat[4], a11 = mat[5], a12 = mat[6], a13 = mat[7], a20 = mat[8], a21 = mat[9], a22 = mat[10], a23 = mat[11], a30 = mat[12], a31 = mat[13], a32 = mat[14], a33 = mat[15];
    return (a30 * a21 * a12 * a03 - a20 * a31 * a12 * a03 - a30 * a11 * a22 * a03 + a10 * a31 * a22 * a03 + a20 * a11 * a32 * a03 - a10 * a21 * a32 * a03 - a30 * a21 * a02 * a13 + a20 * a31 * a02 * a13 + a30 * a01 * a22 * a13 - a00 * a31 * a22 * a13 - a20 * a01 * a32 * a13 + a00 * a21 * a32 * a13 + a30 * a11 * a02 * a23 - a10 * a31 * a02 * a23 - a30 * a01 * a12 * a23 + a00 * a31 * a12 * a23 + a10 * a01 * a32 * a23 - a00 * a11 * a32 * a23 - a20 * a11 * a02 * a33 + a10 * a21 * a02 * a33 + a20 * a01 * a12 * a33 - a00 * a21 * a12 * a33 - a10 * a01 * a22 * a33 + a00 * a11 * a22 * a33);
  };
  /**
 * Calculates the inverse matrix of a mat4
 *
 * _param {mat4} mat mat4 to calculate inverse of
 * _param {mat4} [dest] mat4 receiving inverse matrix. If not specified result is written to mat, null if matrix cannot be inverted
 *
 * @param {Object=} dest
 */ mat4.inverse = function(mat, dest) {
    if (!dest) {
      dest = mat;
    }
    // Cache the matrix values (makes for huge speed increases!)
    var a00 = mat[0], a01 = mat[1], a02 = mat[2], a03 = mat[3], a10 = mat[4], a11 = mat[5], a12 = mat[6], a13 = mat[7], a20 = mat[8], a21 = mat[9], a22 = mat[10], a23 = mat[11], a30 = mat[12], a31 = mat[13], a32 = mat[14], a33 = mat[15], b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32, d = (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06), invDet;
    // Calculate the determinant
    if (!d) {
      return null;
    }
    invDet = 1 / d;
    dest[0] = (a11 * b11 - a12 * b10 + a13 * b09) * invDet;
    dest[1] = (-a01 * b11 + a02 * b10 - a03 * b09) * invDet;
    dest[2] = (a31 * b05 - a32 * b04 + a33 * b03) * invDet;
    dest[3] = (-a21 * b05 + a22 * b04 - a23 * b03) * invDet;
    dest[4] = (-a10 * b11 + a12 * b08 - a13 * b07) * invDet;
    dest[5] = (a00 * b11 - a02 * b08 + a03 * b07) * invDet;
    dest[6] = (-a30 * b05 + a32 * b02 - a33 * b01) * invDet;
    dest[7] = (a20 * b05 - a22 * b02 + a23 * b01) * invDet;
    dest[8] = (a10 * b10 - a11 * b08 + a13 * b06) * invDet;
    dest[9] = (-a00 * b10 + a01 * b08 - a03 * b06) * invDet;
    dest[10] = (a30 * b04 - a31 * b02 + a33 * b00) * invDet;
    dest[11] = (-a20 * b04 + a21 * b02 - a23 * b00) * invDet;
    dest[12] = (-a10 * b09 + a11 * b07 - a12 * b06) * invDet;
    dest[13] = (a00 * b09 - a01 * b07 + a02 * b06) * invDet;
    dest[14] = (-a30 * b03 + a31 * b01 - a32 * b00) * invDet;
    dest[15] = (a20 * b03 - a21 * b01 + a22 * b00) * invDet;
    return dest;
  };
  /**
 * Copies the upper 3x3 elements of a mat4 into another mat4
 *
 * _param {mat4} mat mat4 containing values to copy
 * _param {mat4} [dest] mat4 receiving copied values
 *
 * _returns {mat4} dest is specified, a new mat4 otherwise
 */ mat4.toRotationMat = function(mat, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    dest[0] = mat[0];
    dest[1] = mat[1];
    dest[2] = mat[2];
    dest[3] = mat[3];
    dest[4] = mat[4];
    dest[5] = mat[5];
    dest[6] = mat[6];
    dest[7] = mat[7];
    dest[8] = mat[8];
    dest[9] = mat[9];
    dest[10] = mat[10];
    dest[11] = mat[11];
    dest[12] = 0;
    dest[13] = 0;
    dest[14] = 0;
    dest[15] = 1;
    return dest;
  };
  /**
 * Copies the upper 3x3 elements of a mat4 into a mat3
 *
 * _param {mat4} mat mat4 containing values to copy
 * _param {mat3} [dest] mat3 receiving copied values
 *
 * _returns {mat3} dest is specified, a new mat3 otherwise
 */ mat4.toMat3 = function(mat, dest) {
    if (!dest) {
      dest = mat3.create();
    }
    dest[0] = mat[0];
    dest[1] = mat[1];
    dest[2] = mat[2];
    dest[3] = mat[4];
    dest[4] = mat[5];
    dest[5] = mat[6];
    dest[6] = mat[8];
    dest[7] = mat[9];
    dest[8] = mat[10];
    return dest;
  };
  /**
 * Calculates the inverse of the upper 3x3 elements of a mat4 and copies the result into a mat3
 * The resulting matrix is useful for calculating transformed normals
 *
 * Params:
 * _param {mat4} mat mat4 containing values to invert and copy
 * _param {mat3} [dest] mat3 receiving values
 *
 * _returns {mat3} dest is specified, a new mat3 otherwise, null if the matrix cannot be inverted
 */ mat4.toInverseMat3 = function(mat, dest) {
    // Cache the matrix values (makes for huge speed increases!)
    var a00 = mat[0], a01 = mat[1], a02 = mat[2], a10 = mat[4], a11 = mat[5], a12 = mat[6], a20 = mat[8], a21 = mat[9], a22 = mat[10], b01 = a22 * a11 - a12 * a21, b11 = -a22 * a10 + a12 * a20, b21 = a21 * a10 - a11 * a20, d = a00 * b01 + a01 * b11 + a02 * b21, id;
    if (!d) {
      return null;
    }
    id = 1 / d;
    if (!dest) {
      dest = mat3.create();
    }
    dest[0] = b01 * id;
    dest[1] = (-a22 * a01 + a02 * a21) * id;
    dest[2] = (a12 * a01 - a02 * a11) * id;
    dest[3] = b11 * id;
    dest[4] = (a22 * a00 - a02 * a20) * id;
    dest[5] = (-a12 * a00 + a02 * a10) * id;
    dest[6] = b21 * id;
    dest[7] = (-a21 * a00 + a01 * a20) * id;
    dest[8] = (a11 * a00 - a01 * a10) * id;
    return dest;
  };
  /**
 * Performs a matrix multiplication
 *
 * _param {mat4} mat First operand
 * _param {mat4} mat2 Second operand
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.multiply = function(mat, mat2, dest) {
    if (!dest) {
      dest = mat;
    }
    // Cache the matrix values (makes for huge speed increases!)
    var a00 = mat[0], a01 = mat[1], a02 = mat[2], a03 = mat[3], a10 = mat[4], a11 = mat[5], a12 = mat[6], a13 = mat[7], a20 = mat[8], a21 = mat[9], a22 = mat[10], a23 = mat[11], a30 = mat[12], a31 = mat[13], a32 = mat[14], a33 = mat[15], b00 = mat2[0], b01 = mat2[1], b02 = mat2[2], b03 = mat2[3], b10 = mat2[4], b11 = mat2[5], b12 = mat2[6], b13 = mat2[7], b20 = mat2[8], b21 = mat2[9], b22 = mat2[10], b23 = mat2[11], b30 = mat2[12], b31 = mat2[13], b32 = mat2[14], b33 = mat2[15];
    dest[0] = b00 * a00 + b01 * a10 + b02 * a20 + b03 * a30;
    dest[1] = b00 * a01 + b01 * a11 + b02 * a21 + b03 * a31;
    dest[2] = b00 * a02 + b01 * a12 + b02 * a22 + b03 * a32;
    dest[3] = b00 * a03 + b01 * a13 + b02 * a23 + b03 * a33;
    dest[4] = b10 * a00 + b11 * a10 + b12 * a20 + b13 * a30;
    dest[5] = b10 * a01 + b11 * a11 + b12 * a21 + b13 * a31;
    dest[6] = b10 * a02 + b11 * a12 + b12 * a22 + b13 * a32;
    dest[7] = b10 * a03 + b11 * a13 + b12 * a23 + b13 * a33;
    dest[8] = b20 * a00 + b21 * a10 + b22 * a20 + b23 * a30;
    dest[9] = b20 * a01 + b21 * a11 + b22 * a21 + b23 * a31;
    dest[10] = b20 * a02 + b21 * a12 + b22 * a22 + b23 * a32;
    dest[11] = b20 * a03 + b21 * a13 + b22 * a23 + b23 * a33;
    dest[12] = b30 * a00 + b31 * a10 + b32 * a20 + b33 * a30;
    dest[13] = b30 * a01 + b31 * a11 + b32 * a21 + b33 * a31;
    dest[14] = b30 * a02 + b31 * a12 + b32 * a22 + b33 * a32;
    dest[15] = b30 * a03 + b31 * a13 + b32 * a23 + b33 * a33;
    return dest;
  };
  /**
 * Transforms a vec3 with the given matrix
 * 4th vector component is implicitly '1'
 *
 * _param {mat4} mat mat4 to transform the vector with
 * _param {vec3} vec vec3 to transform
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec3} dest if specified, vec otherwise
 */ mat4.multiplyVec3 = function(mat, vec, dest) {
    if (!dest) {
      dest = vec;
    }
    var x = vec[0], y = vec[1], z = vec[2];
    dest[0] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
    dest[1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
    dest[2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
    return dest;
  };
  /**
 * Transforms a vec4 with the given matrix
 *
 * _param {mat4} mat mat4 to transform the vector with
 * _param {vec4} vec vec4 to transform
 * _param {vec4} [dest] vec4 receiving operation result. If not specified result is written to vec
 *
 * _returns {vec4} dest if specified, vec otherwise
 *
 * @param {Object=} dest
 */ mat4.multiplyVec4 = function(mat, vec, dest) {
    if (!dest) {
      dest = vec;
    }
    var x = vec[0], y = vec[1], z = vec[2], w = vec[3];
    dest[0] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12] * w;
    dest[1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13] * w;
    dest[2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14] * w;
    dest[3] = mat[3] * x + mat[7] * y + mat[11] * z + mat[15] * w;
    return dest;
  };
  /**
 * Translates a matrix by the given vector
 *
 * _param {mat4} mat mat4 to translate
 * _param {vec3} vec vec3 specifying the translation
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.translate = function(mat, vec, dest) {
    var x = vec[0], y = vec[1], z = vec[2], a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23;
    if (!dest || mat === dest) {
      mat[12] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
      mat[13] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
      mat[14] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
      mat[15] = mat[3] * x + mat[7] * y + mat[11] * z + mat[15];
      return mat;
    }
    a00 = mat[0];
    a01 = mat[1];
    a02 = mat[2];
    a03 = mat[3];
    a10 = mat[4];
    a11 = mat[5];
    a12 = mat[6];
    a13 = mat[7];
    a20 = mat[8];
    a21 = mat[9];
    a22 = mat[10];
    a23 = mat[11];
    dest[0] = a00;
    dest[1] = a01;
    dest[2] = a02;
    dest[3] = a03;
    dest[4] = a10;
    dest[5] = a11;
    dest[6] = a12;
    dest[7] = a13;
    dest[8] = a20;
    dest[9] = a21;
    dest[10] = a22;
    dest[11] = a23;
    dest[12] = a00 * x + a10 * y + a20 * z + mat[12];
    dest[13] = a01 * x + a11 * y + a21 * z + mat[13];
    dest[14] = a02 * x + a12 * y + a22 * z + mat[14];
    dest[15] = a03 * x + a13 * y + a23 * z + mat[15];
    return dest;
  };
  /**
 * Scales a matrix by the given vector
 *
 * _param {mat4} mat mat4 to scale
 * _param {vec3} vec vec3 specifying the scale for each axis
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.scale = function(mat, vec, dest) {
    var x = vec[0], y = vec[1], z = vec[2];
    if (!dest || mat === dest) {
      mat[0] *= x;
      mat[1] *= x;
      mat[2] *= x;
      mat[3] *= x;
      mat[4] *= y;
      mat[5] *= y;
      mat[6] *= y;
      mat[7] *= y;
      mat[8] *= z;
      mat[9] *= z;
      mat[10] *= z;
      mat[11] *= z;
      return mat;
    }
    dest[0] = mat[0] * x;
    dest[1] = mat[1] * x;
    dest[2] = mat[2] * x;
    dest[3] = mat[3] * x;
    dest[4] = mat[4] * y;
    dest[5] = mat[5] * y;
    dest[6] = mat[6] * y;
    dest[7] = mat[7] * y;
    dest[8] = mat[8] * z;
    dest[9] = mat[9] * z;
    dest[10] = mat[10] * z;
    dest[11] = mat[11] * z;
    dest[12] = mat[12];
    dest[13] = mat[13];
    dest[14] = mat[14];
    dest[15] = mat[15];
    return dest;
  };
  /**
 * Rotates a matrix by the given angle around the specified axis
 * If rotating around a primary axis (X,Y,Z) one of the specialized rotation functions should be used instead for performance
 *
 * _param {mat4} mat mat4 to rotate
 * _param {number} angle Angle (in radians) to rotate
 * _param {vec3} axis vec3 representing the axis to rotate around
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.rotate = function(mat, angle, axis, dest) {
    var x = axis[0], y = axis[1], z = axis[2], len = Math.sqrt(x * x + y * y + z * z), s, c, t, a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, b00, b01, b02, b10, b11, b12, b20, b21, b22;
    if (!len) {
      return null;
    }
    if (len !== 1) {
      len = 1 / len;
      x *= len;
      y *= len;
      z *= len;
    }
    s = Math.sin(angle);
    c = Math.cos(angle);
    t = 1 - c;
    a00 = mat[0];
    a01 = mat[1];
    a02 = mat[2];
    a03 = mat[3];
    a10 = mat[4];
    a11 = mat[5];
    a12 = mat[6];
    a13 = mat[7];
    a20 = mat[8];
    a21 = mat[9];
    a22 = mat[10];
    a23 = mat[11];
    // Construct the elements of the rotation matrix
    b00 = x * x * t + c;
    b01 = y * x * t + z * s;
    b02 = z * x * t - y * s;
    b10 = x * y * t - z * s;
    b11 = y * y * t + c;
    b12 = z * y * t + x * s;
    b20 = x * z * t + y * s;
    b21 = y * z * t - x * s;
    b22 = z * z * t + c;
    if (!dest) {
      dest = mat;
    } else if (mat !== dest) {
      // If the source and destination differ, copy the unchanged last row
      dest[12] = mat[12];
      dest[13] = mat[13];
      dest[14] = mat[14];
      dest[15] = mat[15];
    }
    // Perform rotation-specific matrix multiplication
    dest[0] = a00 * b00 + a10 * b01 + a20 * b02;
    dest[1] = a01 * b00 + a11 * b01 + a21 * b02;
    dest[2] = a02 * b00 + a12 * b01 + a22 * b02;
    dest[3] = a03 * b00 + a13 * b01 + a23 * b02;
    dest[4] = a00 * b10 + a10 * b11 + a20 * b12;
    dest[5] = a01 * b10 + a11 * b11 + a21 * b12;
    dest[6] = a02 * b10 + a12 * b11 + a22 * b12;
    dest[7] = a03 * b10 + a13 * b11 + a23 * b12;
    dest[8] = a00 * b20 + a10 * b21 + a20 * b22;
    dest[9] = a01 * b20 + a11 * b21 + a21 * b22;
    dest[10] = a02 * b20 + a12 * b21 + a22 * b22;
    dest[11] = a03 * b20 + a13 * b21 + a23 * b22;
    return dest;
  };
  /**
 * Rotates a matrix by the given angle around the X axis
 *
 * _param {mat4} mat mat4 to rotate
 * _param {number} angle Angle (in radians) to rotate
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.rotateX = function(mat, angle, dest) {
    var s = Math.sin(angle), c = Math.cos(angle), a10 = mat[4], a11 = mat[5], a12 = mat[6], a13 = mat[7], a20 = mat[8], a21 = mat[9], a22 = mat[10], a23 = mat[11];
    if (!dest) {
      dest = mat;
    } else if (mat !== dest) {
      // If the source and destination differ, copy the unchanged rows
      dest[0] = mat[0];
      dest[1] = mat[1];
      dest[2] = mat[2];
      dest[3] = mat[3];
      dest[12] = mat[12];
      dest[13] = mat[13];
      dest[14] = mat[14];
      dest[15] = mat[15];
    }
    // Perform axis-specific matrix multiplication
    dest[4] = a10 * c + a20 * s;
    dest[5] = a11 * c + a21 * s;
    dest[6] = a12 * c + a22 * s;
    dest[7] = a13 * c + a23 * s;
    dest[8] = a10 * -s + a20 * c;
    dest[9] = a11 * -s + a21 * c;
    dest[10] = a12 * -s + a22 * c;
    dest[11] = a13 * -s + a23 * c;
    return dest;
  };
  /**
 * Rotates a matrix by the given angle around the Y axis
 *
 * _param {mat4} mat mat4 to rotate
 * _param {number} angle Angle (in radians) to rotate
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.rotateY = function(mat, angle, dest) {
    var s = Math.sin(angle), c = Math.cos(angle), a00 = mat[0], a01 = mat[1], a02 = mat[2], a03 = mat[3], a20 = mat[8], a21 = mat[9], a22 = mat[10], a23 = mat[11];
    if (!dest) {
      dest = mat;
    } else if (mat !== dest) {
      // If the source and destination differ, copy the unchanged rows
      dest[4] = mat[4];
      dest[5] = mat[5];
      dest[6] = mat[6];
      dest[7] = mat[7];
      dest[12] = mat[12];
      dest[13] = mat[13];
      dest[14] = mat[14];
      dest[15] = mat[15];
    }
    // Perform axis-specific matrix multiplication
    dest[0] = a00 * c + a20 * -s;
    dest[1] = a01 * c + a21 * -s;
    dest[2] = a02 * c + a22 * -s;
    dest[3] = a03 * c + a23 * -s;
    dest[8] = a00 * s + a20 * c;
    dest[9] = a01 * s + a21 * c;
    dest[10] = a02 * s + a22 * c;
    dest[11] = a03 * s + a23 * c;
    return dest;
  };
  /**
 * Rotates a matrix by the given angle around the Z axis
 *
 * _param {mat4} mat mat4 to rotate
 * _param {number} angle Angle (in radians) to rotate
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to mat
 */ mat4.rotateZ = function(mat, angle, dest) {
    var s = Math.sin(angle), c = Math.cos(angle), a00 = mat[0], a01 = mat[1], a02 = mat[2], a03 = mat[3], a10 = mat[4], a11 = mat[5], a12 = mat[6], a13 = mat[7];
    if (!dest) {
      dest = mat;
    } else if (mat !== dest) {
      // If the source and destination differ, copy the unchanged last row
      dest[8] = mat[8];
      dest[9] = mat[9];
      dest[10] = mat[10];
      dest[11] = mat[11];
      dest[12] = mat[12];
      dest[13] = mat[13];
      dest[14] = mat[14];
      dest[15] = mat[15];
    }
    // Perform axis-specific matrix multiplication
    dest[0] = a00 * c + a10 * s;
    dest[1] = a01 * c + a11 * s;
    dest[2] = a02 * c + a12 * s;
    dest[3] = a03 * c + a13 * s;
    dest[4] = a00 * -s + a10 * c;
    dest[5] = a01 * -s + a11 * c;
    dest[6] = a02 * -s + a12 * c;
    dest[7] = a03 * -s + a13 * c;
    return dest;
  };
  /**
 * Generates a frustum matrix with the given bounds
 *
 * _param {number} left Left bound of the frustum
 * _param {number} right Right bound of the frustum
 * _param {number} bottom Bottom bound of the frustum
 * _param {number} top Top bound of the frustum
 * _param {number} near Near bound of the frustum
 * _param {number} far Far bound of the frustum
 * _param {mat4} [dest] mat4 frustum matrix will be written into
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ mat4.frustum = function(left, right, bottom, top, near, far, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    var rl = (right - left), tb = (top - bottom), fn = (far - near);
    dest[0] = (near * 2) / rl;
    dest[1] = 0;
    dest[2] = 0;
    dest[3] = 0;
    dest[4] = 0;
    dest[5] = (near * 2) / tb;
    dest[6] = 0;
    dest[7] = 0;
    dest[8] = (right + left) / rl;
    dest[9] = (top + bottom) / tb;
    dest[10] = -(far + near) / fn;
    dest[11] = -1;
    dest[12] = 0;
    dest[13] = 0;
    dest[14] = -(far * near * 2) / fn;
    dest[15] = 0;
    return dest;
  };
  /**
 * Generates a perspective projection matrix with the given bounds
 *
 * _param {number} fovy Vertical field of view
 * _param {number} aspect Aspect ratio. typically viewport width/height
 * _param {number} near Near bound of the frustum
 * _param {number} far Far bound of the frustum
 * _param {mat4} [dest] mat4 frustum matrix will be written into
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ mat4.perspective = function(fovy, aspect, near, far, dest) {
    var top = near * Math.tan(fovy * Math.PI / 360), right = top * aspect;
    return mat4.frustum(-right, right, -top, top, near, far, dest);
  };
  /**
 * Generates a orthogonal projection matrix with the given bounds
 *
 * _param {number} left Left bound of the frustum
 * _param {number} right Right bound of the frustum
 * _param {number} bottom Bottom bound of the frustum
 * _param {number} top Top bound of the frustum
 * _param {number} near Near bound of the frustum
 * _param {number} far Far bound of the frustum
 * _param {mat4} [dest] mat4 frustum matrix will be written into
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ mat4.ortho = function(left, right, bottom, top, near, far, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    var rl = (right - left), tb = (top - bottom), fn = (far - near);
    dest[0] = 2 / rl;
    dest[1] = 0;
    dest[2] = 0;
    dest[3] = 0;
    dest[4] = 0;
    dest[5] = 2 / tb;
    dest[6] = 0;
    dest[7] = 0;
    dest[8] = 0;
    dest[9] = 0;
    dest[10] = -2 / fn;
    dest[11] = 0;
    dest[12] = -(left + right) / rl;
    dest[13] = -(top + bottom) / tb;
    dest[14] = -(far + near) / fn;
    dest[15] = 1;
    return dest;
  };
  /**
 * Generates a look-at matrix with the given eye position, focal point, and up axis
 *
 * _param {vec3} eye Position of the viewer
 * _param {vec3} center Point the viewer is looking at
 * _param {vec3} up vec3 pointing "up"
 * _param {mat4} [dest] mat4 frustum matrix will be written into
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ mat4.lookAt = function(eye, center, up, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    var x0, x1, x2, y0, y1, y2, z0, z1, z2, len, eyex = eye[0], eyey = eye[1], eyez = eye[2], upx = up[0], upy = up[1], upz = up[2], centerx = center[0], centery = center[1], centerz = center[2];
    if (eyex === centerx && eyey === centery && eyez === centerz) {
      return mat4.identity(dest);
    }
    //vec3.direction(eye, center, z);
    z0 = eyex - centerx;
    z1 = eyey - centery;
    z2 = eyez - centerz;
    // normalize (no check needed for 0 because of early return)
    len = 1 / Math.sqrt(z0 * z0 + z1 * z1 + z2 * z2);
    z0 *= len;
    z1 *= len;
    z2 *= len;
    //vec3.normalize(vec3.cross(up, z, x));
    x0 = upy * z2 - upz * z1;
    x1 = upz * z0 - upx * z2;
    x2 = upx * z1 - upy * z0;
    len = Math.sqrt(x0 * x0 + x1 * x1 + x2 * x2);
    if (!len) {
      x0 = 0;
      x1 = 0;
      x2 = 0;
    } else {
      len = 1 / len;
      x0 *= len;
      x1 *= len;
      x2 *= len;
    }
    //vec3.normalize(vec3.cross(z, x, y));
    y0 = z1 * x2 - z2 * x1;
    y1 = z2 * x0 - z0 * x2;
    y2 = z0 * x1 - z1 * x0;
    len = Math.sqrt(y0 * y0 + y1 * y1 + y2 * y2);
    if (!len) {
      y0 = 0;
      y1 = 0;
      y2 = 0;
    } else {
      len = 1 / len;
      y0 *= len;
      y1 *= len;
      y2 *= len;
    }
    dest[0] = x0;
    dest[1] = y0;
    dest[2] = z0;
    dest[3] = 0;
    dest[4] = x1;
    dest[5] = y1;
    dest[6] = z1;
    dest[7] = 0;
    dest[8] = x2;
    dest[9] = y2;
    dest[10] = z2;
    dest[11] = 0;
    dest[12] = -(x0 * eyex + x1 * eyey + x2 * eyez);
    dest[13] = -(y0 * eyex + y1 * eyey + y2 * eyez);
    dest[14] = -(z0 * eyex + z1 * eyey + z2 * eyez);
    dest[15] = 1;
    return dest;
  };
  /**
 * Creates a matrix from a quaternion rotation and vector translation
 * This is equivalent to (but much faster than):
 *
 *     mat4.identity(dest);
 *     mat4.translate(dest, vec);
 *     var quatMat = mat4.create();
 *     quat4.toMat4(quat, quatMat);
 *     mat4.multiply(dest, quatMat);
 *
 * _param {quat4} quat Rotation quaternion
 * _param {vec3} vec Translation vector
 * _param {mat4} [dest] mat4 receiving operation result. If not specified result is written to a new mat4
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ mat4.fromRotationTranslation = function(quat, vec, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    // Quaternion math
    var x = quat[0], y = quat[1], z = quat[2], w = quat[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    dest[0] = 1 - (yy + zz);
    dest[1] = xy + wz;
    dest[2] = xz - wy;
    dest[3] = 0;
    dest[4] = xy - wz;
    dest[5] = 1 - (xx + zz);
    dest[6] = yz + wx;
    dest[7] = 0;
    dest[8] = xz + wy;
    dest[9] = yz - wx;
    dest[10] = 1 - (xx + yy);
    dest[11] = 0;
    dest[12] = vec[0];
    dest[13] = vec[1];
    dest[14] = vec[2];
    dest[15] = 1;
    return dest;
  };
  /**
 * Returns a string representation of a mat4
 *
 * _param {mat4} mat mat4 to represent as a string
 *
 * _returns {string} String representation of mat
 */ mat4.str = function(mat) {
    return "[" + mat[0] + ", " + mat[1] + ", " + mat[2] + ", " + mat[3] + ", " + mat[4] + ", " + mat[5] + ", " + mat[6] + ", " + mat[7] + ", " + mat[8] + ", " + mat[9] + ", " + mat[10] + ", " + mat[11] + ", " + mat[12] + ", " + mat[13] + ", " + mat[14] + ", " + mat[15] + "]";
  };
  /*
 * quat4
 */ /**
 * Creates a new instance of a quat4 using the default array type
 * Any javascript array containing at least 4 numeric elements can serve as a quat4
 *
 * _param {quat4} [quat] quat4 containing values to initialize with
 *
 * _returns {quat4} New quat4
 */ quat4.create = function(quat) {
    var dest = new MatrixArray(4);
    if (quat) {
      dest[0] = quat[0];
      dest[1] = quat[1];
      dest[2] = quat[2];
      dest[3] = quat[3];
    }
    return dest;
  };
  /**
 * Copies the values of one quat4 to another
 *
 * _param {quat4} quat quat4 containing values to copy
 * _param {quat4} dest quat4 receiving copied values
 *
 * _returns {quat4} dest
 */ quat4.set = function(quat, dest) {
    dest[0] = quat[0];
    dest[1] = quat[1];
    dest[2] = quat[2];
    dest[3] = quat[3];
    return dest;
  };
  /**
 * Calculates the W component of a quat4 from the X, Y, and Z components.
 * Assumes that quaternion is 1 unit in length.
 * Any existing W component will be ignored.
 *
 * _param {quat4} quat quat4 to calculate W component of
 * _param {quat4} [dest] quat4 receiving calculated values. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.calculateW = function(quat, dest) {
    var x = quat[0], y = quat[1], z = quat[2];
    if (!dest || quat === dest) {
      quat[3] = -Math.sqrt(Math.abs(1 - x * x - y * y - z * z));
      return quat;
    }
    dest[0] = x;
    dest[1] = y;
    dest[2] = z;
    dest[3] = -Math.sqrt(Math.abs(1 - x * x - y * y - z * z));
    return dest;
  };
  /**
 * Calculates the dot product of two quaternions
 *
 * _param {quat4} quat First operand
 * _param {quat4} quat2 Second operand
 *
 * @return {number} Dot product of quat and quat2
 */ quat4.dot = function(quat, quat2) {
    return quat[0] * quat2[0] + quat[1] * quat2[1] + quat[2] * quat2[2] + quat[3] * quat2[3];
  };
  /**
 * Calculates the inverse of a quat4
 *
 * _param {quat4} quat quat4 to calculate inverse of
 * _param {quat4} [dest] quat4 receiving inverse values. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.inverse = function(quat, dest) {
    var q0 = quat[0], q1 = quat[1], q2 = quat[2], q3 = quat[3], dot = q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3, invDot = dot ? 1 / dot : 0;
    // TODO: Would be faster to return [0,0,0,0] immediately if dot == 0
    if (!dest || quat === dest) {
      quat[0] *= -invDot;
      quat[1] *= -invDot;
      quat[2] *= -invDot;
      quat[3] *= invDot;
      return quat;
    }
    dest[0] = -quat[0] * invDot;
    dest[1] = -quat[1] * invDot;
    dest[2] = -quat[2] * invDot;
    dest[3] = quat[3] * invDot;
    return dest;
  };
  /**
 * Calculates the conjugate of a quat4
 * If the quaternion is normalized, this function is faster than quat4.inverse and produces the same result.
 *
 * _param {quat4} quat quat4 to calculate conjugate of
 * _param {quat4} [dest] quat4 receiving conjugate values. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.conjugate = function(quat, dest) {
    if (!dest || quat === dest) {
      quat[0] *= -1;
      quat[1] *= -1;
      quat[2] *= -1;
      return quat;
    }
    dest[0] = -quat[0];
    dest[1] = -quat[1];
    dest[2] = -quat[2];
    dest[3] = quat[3];
    return dest;
  };
  /**
 * Calculates the length of a quat4
 *
 * Params:
 * _param {quat4} quat quat4 to calculate length of
 *
 * _returns Length of quat
 */ quat4.length = function(quat) {
    var x = quat[0], y = quat[1], z = quat[2], w = quat[3];
    return Math.sqrt(x * x + y * y + z * z + w * w);
  };
  /**
 * Generates a unit quaternion of the same direction as the provided quat4
 * If quaternion length is 0, returns [0, 0, 0, 0]
 *
 * _param {quat4} quat quat4 to normalize
 * _param {quat4} [dest] quat4 receiving operation result. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.normalize = function(quat, dest) {
    if (!dest) {
      dest = quat;
    }
    var x = quat[0], y = quat[1], z = quat[2], w = quat[3], len = Math.sqrt(x * x + y * y + z * z + w * w);
    if (len === 0) {
      dest[0] = 0;
      dest[1] = 0;
      dest[2] = 0;
      dest[3] = 0;
      return dest;
    }
    len = 1 / len;
    dest[0] = x * len;
    dest[1] = y * len;
    dest[2] = z * len;
    dest[3] = w * len;
    return dest;
  };
  /**
 * Performs quaternion addition
 *
 * _param {quat4} quat First operand
 * _param {quat4} quat2 Second operand
 * _param {quat4} [dest] quat4 receiving operation result. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.add = function(quat, quat2, dest) {
    if (!dest || quat === dest) {
      quat[0] += quat2[0];
      quat[1] += quat2[1];
      quat[2] += quat2[2];
      quat[3] += quat2[3];
      return quat;
    }
    dest[0] = quat[0] + quat2[0];
    dest[1] = quat[1] + quat2[1];
    dest[2] = quat[2] + quat2[2];
    dest[3] = quat[3] + quat2[3];
    return dest;
  };
  /**
 * Performs a quaternion multiplication
 *
 * _param {quat4} quat First operand
 * _param {quat4} quat2 Second operand
 * _param {quat4} [dest] quat4 receiving operation result. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.multiply = function(quat, quat2, dest) {
    if (!dest) {
      dest = quat;
    }
    var qax = quat[0], qay = quat[1], qaz = quat[2], qaw = quat[3], qbx = quat2[0], qby = quat2[1], qbz = quat2[2], qbw = quat2[3];
    dest[0] = qax * qbw + qaw * qbx + qay * qbz - qaz * qby;
    dest[1] = qay * qbw + qaw * qby + qaz * qbx - qax * qbz;
    dest[2] = qaz * qbw + qaw * qbz + qax * qby - qay * qbx;
    dest[3] = qaw * qbw - qax * qbx - qay * qby - qaz * qbz;
    return dest;
  };
  /**
 * Transforms a vec3 with the given quaternion
 *
 * _param {quat4} quat quat4 to transform the vector with
 * _param {vec3} vec vec3 to transform
 * _param {vec3} [dest] vec3 receiving operation result. If not specified result is written to vec
 *
 * _returns dest if specified, vec otherwise
 */ quat4.multiplyVec3 = function(quat, vec, dest) {
    if (!dest) {
      dest = vec;
    }
    var x = vec[0], y = vec[1], z = vec[2], qx = quat[0], qy = quat[1], qz = quat[2], qw = quat[3], // calculate quat * vec
    ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x, iw = -qx * x - qy * y - qz * z;
    // calculate result * inverse quat
    dest[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    dest[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    dest[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return dest;
  };
  /**
 * Multiplies the components of a quaternion by a scalar value
 *
 * _param {quat4} quat to scale
 * _param {number} val Value to scale by
 * _param {quat4} [dest] quat4 receiving operation result. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.scale = function(quat, val, dest) {
    if (!dest || quat === dest) {
      quat[0] *= val;
      quat[1] *= val;
      quat[2] *= val;
      quat[3] *= val;
      return quat;
    }
    dest[0] = quat[0] * val;
    dest[1] = quat[1] * val;
    dest[2] = quat[2] * val;
    dest[3] = quat[3] * val;
    return dest;
  };
  /**
 * Calculates a 3x3 matrix from the given quat4
 *
 * _param {quat4} quat quat4 to create matrix from
 * _param {mat3} [dest] mat3 receiving operation result
 *
 * _returns {mat3} dest if specified, a new mat3 otherwise
 */ quat4.toMat3 = function(quat, dest) {
    if (!dest) {
      dest = mat3.create();
    }
    var x = quat[0], y = quat[1], z = quat[2], w = quat[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    dest[0] = 1 - (yy + zz);
    dest[1] = xy + wz;
    dest[2] = xz - wy;
    dest[3] = xy - wz;
    dest[4] = 1 - (xx + zz);
    dest[5] = yz + wx;
    dest[6] = xz + wy;
    dest[7] = yz - wx;
    dest[8] = 1 - (xx + yy);
    return dest;
  };
  /**
 * Calculates a 4x4 matrix from the given quat4
 *
 * _param {quat4} quat quat4 to create matrix from
 * _param {mat4} [dest] mat4 receiving operation result
 *
 * _returns {mat4} dest if specified, a new mat4 otherwise
 */ quat4.toMat4 = function(quat, dest) {
    if (!dest) {
      dest = mat4.create();
    }
    var x = quat[0], y = quat[1], z = quat[2], w = quat[3], x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    dest[0] = 1 - (yy + zz);
    dest[1] = xy + wz;
    dest[2] = xz - wy;
    dest[3] = 0;
    dest[4] = xy - wz;
    dest[5] = 1 - (xx + zz);
    dest[6] = yz + wx;
    dest[7] = 0;
    dest[8] = xz + wy;
    dest[9] = yz - wx;
    dest[10] = 1 - (xx + yy);
    dest[11] = 0;
    dest[12] = 0;
    dest[13] = 0;
    dest[14] = 0;
    dest[15] = 1;
    return dest;
  };
  /**
 * Performs a spherical linear interpolation between two quat4
 *
 * _param {quat4} quat First quaternion
 * _param {quat4} quat2 Second quaternion
 * _param {number} slerp Interpolation amount between the two inputs
 * _param {quat4} [dest] quat4 receiving operation result. If not specified result is written to quat
 *
 * _returns {quat4} dest if specified, quat otherwise
 */ quat4.slerp = function(quat, quat2, slerp, dest) {
    if (!dest) {
      dest = quat;
    }
    var cosHalfTheta = quat[0] * quat2[0] + quat[1] * quat2[1] + quat[2] * quat2[2] + quat[3] * quat2[3], halfTheta, sinHalfTheta, ratioA, ratioB;
    if (Math.abs(cosHalfTheta) >= 1) {
      if (dest !== quat) {
        dest[0] = quat[0];
        dest[1] = quat[1];
        dest[2] = quat[2];
        dest[3] = quat[3];
      }
      return dest;
    }
    halfTheta = Math.acos(cosHalfTheta);
    sinHalfTheta = Math.sqrt(1 - cosHalfTheta * cosHalfTheta);
    if (Math.abs(sinHalfTheta) < .001) {
      dest[0] = (quat[0] * .5 + quat2[0] * .5);
      dest[1] = (quat[1] * .5 + quat2[1] * .5);
      dest[2] = (quat[2] * .5 + quat2[2] * .5);
      dest[3] = (quat[3] * .5 + quat2[3] * .5);
      return dest;
    }
    ratioA = Math.sin((1 - slerp) * halfTheta) / sinHalfTheta;
    ratioB = Math.sin(slerp * halfTheta) / sinHalfTheta;
    dest[0] = (quat[0] * ratioA + quat2[0] * ratioB);
    dest[1] = (quat[1] * ratioA + quat2[1] * ratioB);
    dest[2] = (quat[2] * ratioA + quat2[2] * ratioB);
    dest[3] = (quat[3] * ratioA + quat2[3] * ratioB);
    return dest;
  };
  /**
 * Returns a string representation of a quaternion
 *
 * _param {quat4} quat quat4 to represent as a string
 *
 * _returns {string} String representation of quat
 */ quat4.str = function(quat) {
    return "[" + quat[0] + ", " + quat[1] + ", " + quat[2] + ", " + quat[3] + "]";
  };
  return {
    vec3,
    mat3,
    mat4,
    quat4
  };
}))();

var GLImmediateSetup = {};

const GL_ALPHA_TEST = 3008;

const GL_ALPHA_TEST_FUNC = 3009;

const GL_ALPHA_TEST_REF = 3010;

const GL_CLIP_PLANE0 = 12288;

const GL_COLOR_ARRAY = 32886;

const GL_COLOR_ARRAY_SIZE = 32897;

const GL_COLOR_ARRAY_STRIDE = 32899;

const GL_COLOR_ARRAY_TYPE = 32898;

const GL_EXTENSIONS = 7939;

const GL_FALSE = 0;

const GL_FOG = 2912;

const GL_FOG_COLOR = 2918;

const GL_FOG_DENSITY = 2914;

const GL_FOG_END = 2916;

const GL_FOG_MODE = 2917;

const GL_FOG_START = 2915;

const GL_LIGHT0 = 16384;

const GL_LIGHTING = 2896;

const GL_LIGHT_MODEL_AMBIENT = 2899;

const GL_MATRIX_MODE = 2976;

const GL_MAX_CLIP_PLANES = 3378;

const GL_MAX_FRAGMENT_UNIFORM_COMPONENTS_ARB = 35657;

const GL_MAX_TEXTURE_COORDS = 34929;

const GL_MAX_TEXTURE_UNITS = 34018;

const GL_MAX_VARYING_FLOATS_ARB = 35659;

const GL_MAX_VERTEX_UNIFORM_COMPONENTS_ARB = 35658;

const GL_MODELVIEW = 5888;

const GL_MODELVIEW_MATRIX = 2982;

const GL_NORMAL_ARRAY = 32885;

const GL_PROJECTION_MATRIX = 2983;

const GL_TEXTURE_COMPRESSION_HINT = 34031;

const GL_TEXTURE_COORD_ARRAY = 32888;

const GL_TEXTURE_COORD_ARRAY_SIZE = 32904;

const GL_TEXTURE_COORD_ARRAY_STRIDE = 32906;

const GL_TEXTURE_COORD_ARRAY_TYPE = 32905;

const GL_TEXTURE_MATRIX = 2984;

const GL_TRUE = 1;

const GL_VERTEX_ARRAY = 32884;

const GL_VERTEX_ARRAY_SIZE = 32890;

const GL_VERTEX_ARRAY_STRIDE = 32892;

const GL_VERTEX_ARRAY_TYPE = 32891;

var getEmscriptenSupportedExtensions = ctx => {
  // Restrict the list of advertised extensions to those that we actually
  // support.
  var supportedExtensions = [ // WebGL 1 extensions
  "ANGLE_instanced_arrays", "EXT_blend_minmax", "EXT_disjoint_timer_query", "EXT_frag_depth", "EXT_shader_texture_lod", "EXT_sRGB", "OES_element_index_uint", "OES_fbo_render_mipmap", "OES_standard_derivatives", "OES_texture_float", "OES_texture_half_float", "OES_texture_half_float_linear", "OES_vertex_array_object", "WEBGL_color_buffer_float", "WEBGL_depth_texture", "WEBGL_draw_buffers", // WebGL 1 and WebGL 2 extensions
  "EXT_clip_control", "EXT_color_buffer_half_float", "EXT_depth_clamp", "EXT_float_blend", "EXT_polygon_offset_clamp", "EXT_texture_compression_bptc", "EXT_texture_compression_rgtc", "EXT_texture_filter_anisotropic", "EXT_texture_mirror_clamp_to_edge", "KHR_parallel_shader_compile", "OES_texture_float_linear", "WEBGL_blend_func_extended", "WEBGL_compressed_texture_astc", "WEBGL_compressed_texture_etc", "WEBGL_compressed_texture_etc1", "WEBGL_compressed_texture_pvrtc", "WEBGL_compressed_texture_s3tc", "WEBGL_compressed_texture_s3tc_srgb", "WEBGL_debug_renderer_info", "WEBGL_debug_shaders", "WEBGL_lose_context", "WEBGL_multi_draw", "WEBGL_polygon_mode" ];
  // .getSupportedExtensions() can return null if context is lost, so coerce to empty array.
  return ctx.getSupportedExtensions()?.filter(ext => supportedExtensions.includes(ext)) ?? [];
};

var _emscripten_glAttachShader = (program, shader) => {
  GLctx.attachShader(GL.programs[program], GL.shaders[shader]);
};

var UTF8Decoder = globalThis.TextDecoder && new TextDecoder;

/**
   * heapOrArray is either a regular array, or a JavaScript typed array view.
   * @param {number} idx
   * @param {number=} maxBytesToRead
   * @param {boolean=} ignoreNul
   * @return {number}
   */ var findStringEnd = (heapOrArray, idx, maxBytesToRead, ignoreNul) => {
  var maxIdx = idx + maxBytesToRead;
  if (ignoreNul) return maxIdx;
  // TextDecoder needs to know the byte length in advance, it doesn't stop on
  // null terminator by itself.
  // As a tiny code save trick, compare idx against maxIdx using a negation,
  // so that maxBytesToRead=undefined/NaN means Infinity.
  while (heapOrArray[idx] && !(idx >= maxIdx)) ++idx;
  return idx;
};

/**
   * Given a pointer 'idx' to a null-terminated UTF8-encoded string in the given
   * array that contains uint8 values, returns a copy of that string as a
   * Javascript String object.
   * heapOrArray is either a regular array, or a JavaScript typed array view.
   * @param {number=} idx
   * @param {number=} maxBytesToRead
   * @param {boolean=} ignoreNul - If true, the function will not stop on a NUL character.
   * @return {string}
   */ var UTF8ArrayToString = (heapOrArray, idx = 0, maxBytesToRead, ignoreNul) => {
  var endPtr = findStringEnd(heapOrArray, idx, maxBytesToRead, ignoreNul);
  // When using conditional TextDecoder, skip it for short strings as the overhead of the native call is not worth it.
  if (endPtr - idx > 16 && heapOrArray.buffer && UTF8Decoder) {
    return UTF8Decoder.decode(heapOrArray.buffer instanceof ArrayBuffer ? heapOrArray.subarray(idx, endPtr) : heapOrArray.slice(idx, endPtr));
  }
  var str = "";
  while (idx < endPtr) {
    // For UTF8 byte structure, see:
    // http://en.wikipedia.org/wiki/UTF-8#Description
    // https://www.ietf.org/rfc/rfc2279.txt
    // https://tools.ietf.org/html/rfc3629
    var u0 = heapOrArray[idx++];
    if (!(u0 & 128)) {
      str += String.fromCharCode(u0);
      continue;
    }
    var u1 = heapOrArray[idx++] & 63;
    if ((u0 & 224) == 192) {
      str += String.fromCharCode(((u0 & 31) << 6) | u1);
      continue;
    }
    var u2 = heapOrArray[idx++] & 63;
    if ((u0 & 240) == 224) {
      u0 = ((u0 & 15) << 12) | (u1 << 6) | u2;
    } else {
      u0 = ((u0 & 7) << 18) | (u1 << 12) | (u2 << 6) | (heapOrArray[idx++] & 63);
    }
    if (u0 < 65536) {
      str += String.fromCharCode(u0);
    } else {
      var ch = u0 - 65536;
      str += String.fromCharCode(55296 | (ch >> 10), 56320 | (ch & 1023));
    }
  }
  return str;
};

var UTF8ToString_cache = {};

/**
   * Given a pointer 'ptr' to a null-terminated UTF8-encoded string in the
   * emscripten HEAP, returns a copy of that string as a Javascript String object.
   *
   * @param {number} ptr
   * @param {number=} maxBytesToRead - An optional length that specifies the
   *   maximum number of bytes to read. You can omit this parameter to scan the
   *   string until the first 0 byte. If maxBytesToRead is passed, and the string
   *   at [ptr, ptr+maxBytesToReadr[ contains a null byte in the middle, then the
   *   string will cut short at that byte index.
   * @param {boolean=} ignoreNul - If true, the function will not stop on a NUL character.
   * @return {string}
   */ var UTF8ToString = (ptr, maxBytesToRead, ignoreNul) => {
  // Only cache full string reads (when maxBytesToRead is omitted).
  // We use `== null` here since its shorter than `=== undefined`
  var useCache = maxBytesToRead == null && ptr >= 1024 && ptr < 179241;
  if (useCache) {
    var rtn = UTF8ToString_cache[ptr];
    if (rtn != null) {
      return rtn;
    }
  }
  var rtn = ptr ? UTF8ArrayToString((growMemViews(), HEAPU8), ptr, maxBytesToRead, ignoreNul) : "";
  if (useCache) {
    UTF8ToString_cache[ptr] = rtn;
  }
  return rtn;
};

var _emscripten_glBindAttribLocation = (program, index, name) => {
  GLctx.bindAttribLocation(GL.programs[program], index, UTF8ToString(name));
};

const GL_ARRAY_BUFFER = 34962;

const GL_ELEMENT_ARRAY_BUFFER = 34963;

var _emscripten_glBindBuffer = (target, buffer) => {
  if (target == GL_ARRAY_BUFFER) {
    GLctx.currentArrayBufferBinding = buffer;
    GLImmediate.lastArrayBuffer = buffer;
  } else if (target == GL_ELEMENT_ARRAY_BUFFER) {
    GLctx.currentElementArrayBufferBinding = buffer;
  }
  GLctx.bindBuffer(target, GL.buffers[buffer]);
};

var _emscripten_glCompileShader = shader => {
  GLctx.compileShader(GL.shaders[shader]);
};

var _emscripten_glCreateShader = shaderType => {
  var id = GL.getNewId(GL.shaders);
  GL.shaders[id] = GLctx.createShader(shaderType);
  return id;
};

var _emscripten_glDeleteProgram = id => {
  if (!id) return;
  var program = GL.programs[id];
  if (!program) {
    // glDeleteProgram actually signals an error when deleting a nonexisting
    // object, unlike some other GL delete functions.
    GL.recordError(GL_INVALID_VALUE);
    return;
  }
  GLctx.deleteProgram(program);
  program.name = 0;
  GL.programs[id] = null;
};

var _emscripten_glDetachShader = (program, shader) => {
  GLctx.detachShader(GL.programs[program], GL.shaders[shader]);
};

var _emscripten_glDisableVertexAttribArray = index => {
  GLctx.disableVertexAttribArray(index);
};

var _emscripten_glEnableVertexAttribArray = index => {
  GLctx.enableVertexAttribArray(index);
};

var _emscripten_glGetBooleanv = (name_, p) => emscriptenWebGLGet(name_, p, EM_FUNC_SIG_PARAM_B);

var _emscripten_glGetFloatv = (name_, p) => emscriptenWebGLGet(name_, p, EM_FUNC_SIG_PARAM_F);

const GL_RENDERER = 7937;

const GL_SHADING_LANGUAGE_VERSION = 35724;

const GL_UNMASKED_RENDERER_WEBGL = 37446;

const GL_UNMASKED_VENDOR_WEBGL = 37445;

const GL_VENDOR = 7936;

const GL_VERSION = 7938;

var webglGetExtensions = () => {
  var exts = getEmscriptenSupportedExtensions(GLctx);
  exts = exts.concat(exts.map(e => "GL_" + e));
  return exts;
};

var _emscripten_glGetString = name_ => {
  var ret = GL.stringCache[name_];
  if (!ret) {
    switch (name_) {
     case GL_EXTENSIONS:
      ret = stringToNewUTF8(webglGetExtensions().join(" "));
      break;

     case GL_VENDOR:
     case GL_RENDERER:
     case GL_UNMASKED_VENDOR_WEBGL:
     case GL_UNMASKED_RENDERER_WEBGL:
      var s = GLctx.getParameter(name_);
      if (!s) {
        GL.recordError(GL_INVALID_ENUM);
      }
      ret = s ? stringToNewUTF8(s) : 0;
      break;

     case GL_VERSION:
      var webGLVersion = GLctx.getParameter(GL_VERSION);
      // return GLES version string corresponding to the version of the WebGL context
      var glVersion = `OpenGL ES 2.0 (${webGLVersion})`;
      ret = stringToNewUTF8(glVersion);
      break;

     case GL_SHADING_LANGUAGE_VERSION:
      var glslVersion = GLctx.getParameter(GL_SHADING_LANGUAGE_VERSION);
      // extract the version number 'N.M' from the string 'WebGL GLSL ES N.M ...'
      var ver_re = /^WebGL GLSL ES ([0-9]\.[0-9][0-9]?)(?:$| .*)/;
      var ver_num = glslVersion.match(ver_re);
      if (ver_num !== null) {
        if (ver_num[1].length == 3) ver_num[1] = ver_num[1] + "0";
        // ensure minor version has 2 digits
        glslVersion = `OpenGL ES GLSL ES ${ver_num[1]} (${glslVersion})`;
      }
      ret = stringToNewUTF8(glslVersion);
      break;

     default:
      GL.recordError(GL_INVALID_ENUM);
    }
    GL.stringCache[name_] = ret;
  }
  return ret;
};

var _emscripten_glHint = (x0, x1) => GLctx.hint(x0, x1);

var _emscripten_glIsEnabled = x0 => GLctx.isEnabled(x0);

var _emscripten_glLinkProgram = program => {
  program = GL.programs[program];
  GLctx.linkProgram(program);
  // Invalidate earlier computed uniform->ID mappings, those have now become stale
  program.uniformLocsById = 0;
  // Mark as null-like so that glGetUniformLocation() knows to populate this again.
  program.uniformSizeAndIdsByName = {};
};

var _emscripten_glShaderSource = (shader, count, string, length) => {
  var source = GL.getSource(shader, count, string, length);
  GLctx.shaderSource(GL.shaders[shader], source);
};

var _emscripten_glUseProgram = program => {
  program = GL.programs[program];
  GLctx.useProgram(program);
  // Record the currently active program so that we can access the uniform
  // mapping table of that program.
  GLctx.currentProgram = program;
};

var _emscripten_glVertexAttribPointer = (index, size, type, normalized, stride, ptr) => {
  GLctx.vertexAttribPointer(index, size, type, !!normalized, stride, ptr);
};

var GLEmulation = {
  fogStart: 0,
  fogEnd: 1,
  fogDensity: 1,
  fogMode: 2048,
  fogEnabled: false,
  clipPlaneEnabled: [ false, false, false, false, false, false ],
  clipPlaneEquation: [],
  lightingEnabled: false,
  lightModelAmbient: null,
  lightModelTwoSide: false,
  materialAmbient: null,
  materialDiffuse: null,
  materialSpecular: null,
  materialShininess: 0,
  materialEmission: null,
  lightEnabled: [ false, false, false, false, false, false, false, false ],
  lightAmbient: [],
  lightDiffuse: [],
  lightSpecular: [],
  lightPosition: [],
  alphaTestEnabled: false,
  alphaTestFunc: 519,
  alphaTestRef: 0,
  pointSize: 1,
  vaos: [],
  currentVao: null,
  enabledVertexAttribArrays: {},
  hasRunInit: false,
  findToken(source, token) {
    function isIdentChar(ch) {
      if (ch >= 48 && ch <= 57) // 0-9
      return true;
      if (ch >= 65 && ch <= 90) // A-Z
      return true;
      if (ch >= 97 && ch <= 122) // a-z
      return true;
      return false;
    }
    var i = -1;
    do {
      i = source.indexOf(token, i + 1);
      if (i < 0) {
        break;
      }
      if (i > 0 && isIdentChar(source[i - 1])) {
        continue;
      }
      i += token.length;
      if (i < source.length - 1 && isIdentChar(source[i + 1])) {
        continue;
      }
      return true;
    } while (true);
    return false;
  },
  init() {
    // Do not activate immediate/emulation code (e.g. replace glDrawElements)
    // when in FULL_ES2 mode.  We do not need full emulation, we instead
    // emulate client-side arrays etc. in FULL_ES2 code in a straightforward
    // manner, and avoid not having a bound buffer be ambiguous between es2
    // emulation code and legacy gl emulation code.
    if (GLEmulation.hasRunInit) {
      return;
    }
    GLEmulation.hasRunInit = true;
    GLEmulation.fogColor = new Float32Array(4);
    for (var clipPlaneId = 0; clipPlaneId < GLEMU_MAX_CLIP_PLANES; clipPlaneId++) {
      GLEmulation.clipPlaneEquation[clipPlaneId] = new Float32Array(4);
    }
    // set defaults for GL_LIGHTING
    GLEmulation.lightModelAmbient = new Float32Array([ .2, .2, .2, 1 ]);
    GLEmulation.materialAmbient = new Float32Array([ .2, .2, .2, 1 ]);
    GLEmulation.materialDiffuse = new Float32Array([ .8, .8, .8, 1 ]);
    GLEmulation.materialSpecular = new Float32Array([ 0, 0, 0, 1 ]);
    GLEmulation.materialEmission = new Float32Array([ 0, 0, 0, 1 ]);
    for (var lightId = 0; lightId < GLEMU_MAX_LIGHTS; lightId++) {
      GLEmulation.lightAmbient[lightId] = new Float32Array([ 0, 0, 0, 1 ]);
      GLEmulation.lightDiffuse[lightId] = lightId ? new Float32Array([ 0, 0, 0, 1 ]) : new Float32Array([ 1, 1, 1, 1 ]);
      GLEmulation.lightSpecular[lightId] = lightId ? new Float32Array([ 0, 0, 0, 1 ]) : new Float32Array([ 1, 1, 1, 1 ]);
      GLEmulation.lightPosition[lightId] = new Float32Array([ 0, 0, 1, 0 ]);
    }
    // Add some emulation workarounds
    err("WARNING: using emscripten GL emulation. This is a collection of limited workarounds, do not expect it to work.");
    err("WARNING: using emscripten GL emulation unsafe opts. If weirdness happens, try -sGL_UNSAFE_OPTS=0");
    // XXX some of the capabilities we don't support may lead to incorrect rendering, if we do not emulate them in shaders
    var validCapabilities = {
      2884: 1,
      3042: 1,
      3024: 1,
      2960: 1,
      2929: 1,
      3089: 1,
      32823: 1,
      32926: 1,
      32928: 1
    };
    var orig_glEnable = _glEnable;
    _glEnable = _emscripten_glEnable = cap => {
      // Clean up the renderer on any change to the rendering state. The optimization of
      // skipping renderer setup is aimed at the case of multiple glDraw* right after each other
      GLImmediate.lastRenderer?.cleanup();
      if (cap == GL_FOG) {
        if (GLEmulation.fogEnabled != true) {
          GLImmediate.currentRenderer = null;
          // Fog parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.fogEnabled = true;
        }
        return;
      } else if ((cap >= GL_CLIP_PLANE0) && (cap < GL_CLIP_PLANE0 + GLEMU_MAX_CLIP_PLANES)) {
        var clipPlaneId = cap - GL_CLIP_PLANE0;
        if (GLEmulation.clipPlaneEnabled[clipPlaneId] != true) {
          GLImmediate.currentRenderer = null;
          // clip plane parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.clipPlaneEnabled[clipPlaneId] = true;
        }
        return;
      } else if ((cap >= GL_LIGHT0) && (cap < GL_LIGHT0 + GLEMU_MAX_LIGHTS)) {
        var lightId = cap - GL_LIGHT0;
        if (GLEmulation.lightEnabled[lightId] != true) {
          GLImmediate.currentRenderer = null;
          // light parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.lightEnabled[lightId] = true;
        }
        return;
      } else if (cap == GL_LIGHTING) {
        if (GLEmulation.lightingEnabled != true) {
          GLImmediate.currentRenderer = null;
          // light parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.lightingEnabled = true;
        }
        return;
      } else if (cap == GL_ALPHA_TEST) {
        if (GLEmulation.alphaTestEnabled != true) {
          GLImmediate.currentRenderer = null;
          // alpha testing is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.alphaTestEnabled = true;
        }
        return;
      } else if (cap == GL_TEXTURE_2D) {
        // XXX not according to spec, and not in desktop GL, but works in some GLES1.x apparently, so support
        // it by forwarding to glEnableClientState
        /* Actually, let's not, for now. (This sounds exceedingly broken)
           * This is in gl_ps_workaround2.c.
          _glEnableClientState(cap);
          */ return;
      } else if (!(cap in validCapabilities)) {
        return;
      }
      orig_glEnable(cap);
    };
    var orig_glDisable = _glDisable;
    _glDisable = _emscripten_glDisable = cap => {
      GLImmediate.lastRenderer?.cleanup();
      if (cap == GL_FOG) {
        if (GLEmulation.fogEnabled != false) {
          GLImmediate.currentRenderer = null;
          // Fog parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.fogEnabled = false;
        }
        return;
      } else if ((cap >= GL_CLIP_PLANE0) && (cap < GL_CLIP_PLANE0 + GLEMU_MAX_CLIP_PLANES)) {
        var clipPlaneId = cap - GL_CLIP_PLANE0;
        if (GLEmulation.clipPlaneEnabled[clipPlaneId] != false) {
          GLImmediate.currentRenderer = null;
          // clip plane parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.clipPlaneEnabled[clipPlaneId] = false;
        }
        return;
      } else if ((cap >= GL_LIGHT0) && (cap < GL_LIGHT0 + GLEMU_MAX_LIGHTS)) {
        var lightId = cap - GL_LIGHT0;
        if (GLEmulation.lightEnabled[lightId] != false) {
          GLImmediate.currentRenderer = null;
          // light parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.lightEnabled[lightId] = false;
        }
        return;
      } else if (cap == GL_LIGHTING) {
        if (GLEmulation.lightingEnabled != false) {
          GLImmediate.currentRenderer = null;
          // light parameter is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.lightingEnabled = false;
        }
        return;
      } else if (cap == GL_ALPHA_TEST) {
        if (GLEmulation.alphaTestEnabled != false) {
          GLImmediate.currentRenderer = null;
          // alpha testing is part of the FFP shader state, we must re-lookup the renderer to use.
          GLEmulation.alphaTestEnabled = false;
        }
        return;
      } else if (cap == GL_TEXTURE_2D) {
        // XXX not according to spec, and not in desktop GL, but works in some GLES1.x apparently, so support
        // it by forwarding to glDisableClientState
        /* Actually, let's not, for now. (This sounds exceedingly broken)
           * This is in gl_ps_workaround2.c.
          _glDisableClientState(cap);
          */ return;
      } else if (!(cap in validCapabilities)) {
        return;
      }
      orig_glDisable(cap);
    };
    var orig_glIsEnabled = _glIsEnabled;
    _glIsEnabled = _emscripten_glIsEnabled = cap => {
      if (cap == GL_FOG) {
        return GLEmulation.fogEnabled ? GL_TRUE : GL_FALSE;
      } else if ((cap >= GL_CLIP_PLANE0) && (cap < GL_CLIP_PLANE0 + GLEMU_MAX_CLIP_PLANES)) {
        var clipPlaneId = cap - GL_CLIP_PLANE0;
        return GLEmulation.clipPlaneEnabled[clipPlaneId] ? GL_TRUE : GL_FALSE;
      } else if ((cap >= GL_LIGHT0) && (cap < GL_LIGHT0 + GLEMU_MAX_LIGHTS)) {
        var lightId = cap - GL_LIGHT0;
        return GLEmulation.lightEnabled[lightId] ? GL_TRUE : GL_FALSE;
      } else if (cap == GL_LIGHTING) {
        return GLEmulation.lightingEnabled ? GL_TRUE : GL_FALSE;
      } else if (cap == GL_ALPHA_TEST) {
        return GLEmulation.alphaTestEnabled ? GL_TRUE : GL_FALSE;
      } else if (!(cap in validCapabilities)) {
        return GL_FALSE;
      }
      return GLctx.isEnabled(cap);
    };
    var orig_glGetBooleanv = _glGetBooleanv;
    _glGetBooleanv = _emscripten_glGetBooleanv = (pname, p) => {
      var attrib = GLEmulation.getAttributeFromCapability(pname);
      if (attrib !== null) {
        var result = GLImmediate.enabledClientAttributes[attrib];
        (growMemViews(), HEAP8)[p] = result === true ? GL_TRUE : GL_FALSE;
        return;
      }
      orig_glGetBooleanv(pname, p);
    };
    var orig_glGetIntegerv = _glGetIntegerv;
    _glGetIntegerv = _emscripten_glGetIntegerv = (pname, params) => {
      switch (pname) {
       case GL_MAX_TEXTURE_UNITS:
        pname = GLctx.MAX_TEXTURE_IMAGE_UNITS;
        break;

       case GL_MAX_VERTEX_UNIFORM_COMPONENTS_ARB:
        {
          var result = GLctx.getParameter(GLctx.MAX_VERTEX_UNIFORM_VECTORS);
          (growMemViews(), HEAP32)[((params) >> 2)] = result * 4;
          // GLES gives num of 4-element vectors, GL wants individual components, so multiply
          return;
        }

       case GL_MAX_FRAGMENT_UNIFORM_COMPONENTS_ARB:
        {
          var result = GLctx.getParameter(GLctx.MAX_FRAGMENT_UNIFORM_VECTORS);
          (growMemViews(), HEAP32)[((params) >> 2)] = result * 4;
          // GLES gives num of 4-element vectors, GL wants individual components, so multiply
          return;
        }

       case GL_MAX_VARYING_FLOATS_ARB:
        {
          var result = GLctx.getParameter(GLctx.MAX_VARYING_VECTORS);
          (growMemViews(), HEAP32)[((params) >> 2)] = result * 4;
          // GLES gives num of 4-element vectors, GL wants individual components, so multiply
          return;
        }

       case GL_MAX_TEXTURE_COORDS:
        pname = GLctx.MAX_COMBINED_TEXTURE_IMAGE_UNITS;
        break;

       case GL_VERTEX_ARRAY_SIZE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_VERTEX];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.size : 0;
          return;
        }

       case GL_VERTEX_ARRAY_TYPE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_VERTEX];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.type : 0;
          return;
        }

       case GL_VERTEX_ARRAY_STRIDE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_VERTEX];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.stride : 0;
          return;
        }

       case GL_COLOR_ARRAY_SIZE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_COLOR];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.size : 0;
          return;
        }

       case GL_COLOR_ARRAY_TYPE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_COLOR];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.type : 0;
          return;
        }

       case GL_COLOR_ARRAY_STRIDE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_COLOR];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.stride : 0;
          return;
        }

       case GL_TEXTURE_COORD_ARRAY_SIZE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_TEXTURE0 + GLImmediate.clientActiveTexture];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.size : 0;
          return;
        }

       case GL_TEXTURE_COORD_ARRAY_TYPE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_TEXTURE0 + GLImmediate.clientActiveTexture];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.type : 0;
          return;
        }

       case GL_TEXTURE_COORD_ARRAY_STRIDE:
        {
          var attribute = GLImmediate.clientAttributes[GL_IMMEDIATE_TEXTURE0 + GLImmediate.clientActiveTexture];
          (growMemViews(), HEAP32)[((params) >> 2)] = attribute ? attribute.stride : 0;
          return;
        }

       case GL_MAX_CLIP_PLANES:
        {
          (growMemViews(), HEAP32)[((params) >> 2)] = GLEMU_MAX_CLIP_PLANES;
          // all implementations need to support at least 6
          return;
        }

       case GL_MATRIX_MODE:
        {
          (growMemViews(), HEAP32)[((params) >> 2)] = GLImmediate.currentMatrix + GL_MODELVIEW;
          return;
        }

       case GL_ALPHA_TEST_FUNC:
        {
          (growMemViews(), HEAP32)[((params) >> 2)] = GLEmulation.alphaTestFunc;
          return;
        }
      }
      orig_glGetIntegerv(pname, params);
    };
    var orig_glGetString = _glGetString;
    _glGetString = _emscripten_glGetString = name_ => {
      if (GL.stringCache[name_]) return GL.stringCache[name_];
      switch (name_) {
       case GL_EXTENSIONS:
        // Add various extensions that we can support
        var ret = stringToNewUTF8(getEmscriptenSupportedExtensions(GLctx).join(" ") + " GL_EXT_texture_env_combine GL_ARB_texture_env_crossbar GL_ATI_texture_env_combine3 GL_NV_texture_env_combine4 GL_EXT_texture_env_dot3 GL_ARB_multitexture GL_ARB_vertex_buffer_object GL_EXT_framebuffer_object GL_ARB_vertex_program GL_ARB_fragment_program GL_ARB_shading_language_100 GL_ARB_shader_objects GL_ARB_vertex_shader GL_ARB_fragment_shader GL_ARB_texture_cube_map GL_EXT_draw_range_elements" + (GL.currentContext.compressionExt ? " GL_ARB_texture_compression GL_EXT_texture_compression_s3tc" : "") + (GL.currentContext.anisotropicExt ? " GL_EXT_texture_filter_anisotropic" : ""));
        return GL.stringCache[name_] = ret;
      }
      return orig_glGetString(name_);
    };
    // Do some automatic rewriting to work around GLSL differences. Note that this must be done in
    // tandem with the rest of the program, by itself it cannot suffice.
    // Note that we need to remember shader types for this rewriting, saving sources makes it easier to debug.
    GL.shaderInfos = {};
    var orig_glCreateShader = _glCreateShader;
    _glCreateShader = _emscripten_glCreateShader = shaderType => {
      var id = orig_glCreateShader(shaderType);
      GL.shaderInfos[id] = {
        type: shaderType,
        ftransform: false
      };
      return id;
    };
    function ensurePrecision(source) {
      if (!/precision +(low|medium|high)p +float *;/.test(source)) {
        source = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n" + source;
      }
      return source;
    }
    var orig_glShaderSource = _glShaderSource;
    _glShaderSource = _emscripten_glShaderSource = (shader, count, string, length) => {
      var source = GL.getSource(shader, count, string, length);
      // XXX We add attributes and uniforms to shaders. The program can ask for the # of them, and see the
      // ones we generated, potentially confusing it? Perhaps we should hide them.
      if (GL.shaderInfos[shader].type == GLctx.VERTEX_SHADER) {
        // Replace ftransform() with explicit project/modelview transforms, and add position and matrix info.
        var has_pm = source.search(/u_projection/) >= 0;
        var has_mm = source.search(/u_modelView/) >= 0;
        var has_pv = source.search(/a_position/) >= 0;
        var need_pm = 0, need_mm = 0, need_pv = 0;
        var old = source;
        source = source.replace(/ftransform\(\)/g, "(u_projection * u_modelView * a_position)");
        if (old != source) need_pm = need_mm = need_pv = 1;
        old = source;
        source = source.replace(/gl_ProjectionMatrix/g, "u_projection");
        if (old != source) need_pm = 1;
        old = source;
        source = source.replace(/gl_ModelViewMatrixTranspose\[2\]/g, "vec4(u_modelView[0][2], u_modelView[1][2], u_modelView[2][2], u_modelView[3][2])");
        // XXX extremely inefficient
        if (old != source) need_mm = 1;
        old = source;
        source = source.replace(/gl_ModelViewMatrix/g, "u_modelView");
        if (old != source) need_mm = 1;
        old = source;
        source = source.replace(/gl_Vertex/g, "a_position");
        if (old != source) need_pv = 1;
        old = source;
        source = source.replace(/gl_ModelViewProjectionMatrix/g, "(u_projection * u_modelView)");
        if (old != source) need_pm = need_mm = 1;
        if (need_pv && !has_pv) source = "attribute vec4 a_position; \n" + source;
        if (need_mm && !has_mm) source = "uniform mat4 u_modelView; \n" + source;
        if (need_pm && !has_pm) source = "uniform mat4 u_projection; \n" + source;
        GL.shaderInfos[shader].ftransform = need_pm || need_mm || need_pv;
        // we will need to provide the fixed function stuff as attributes and uniforms
        for (var i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
          // XXX To handle both regular texture mapping and cube mapping, we use vec4 for tex coordinates.
          old = source;
          var need_vtc = source.search(`v_texCoord${i}`) == -1;
          source = source.replace(new RegExp(`gl_TexCoord\\[${i}\\]`, "g"), `v_texCoord${i}`).replace(new RegExp(`gl_MultiTexCoord${i}`, "g"), `a_texCoord${i}`);
          if (source != old) {
            source = `attribute vec4 a_texCoord${i}; \n${source}`;
            if (need_vtc) {
              source = `varying vec4 v_texCoord${i};   \n${source}`;
            }
          }
          old = source;
          source = source.replace(new RegExp(`gl_TextureMatrix\\[${i}\\]`, "g"), `u_textureMatrix${i}`);
          if (source != old) {
            source = `uniform mat4 u_textureMatrix${i}; \n${source}`;
          }
        }
        if (source.includes("gl_FrontColor")) {
          source = "varying vec4 v_color; \n" + source.replace(/gl_FrontColor/g, "v_color");
        }
        if (source.includes("gl_Color")) {
          source = "attribute vec4 a_color; \n" + source.replace(/gl_Color/g, "a_color");
        }
        if (source.includes("gl_Normal")) {
          source = "attribute vec3 a_normal; \n" + source.replace(/gl_Normal/g, "a_normal");
        }
        // fog
        if (source.includes("gl_FogFragCoord")) {
          source = "varying float v_fogFragCoord;   \n" + source.replace(/gl_FogFragCoord/g, "v_fogFragCoord");
        }
      } else {
        // Fragment shader
        for (i = 0; i < GLImmediate.MAX_TEXTURES; i++) {
          old = source;
          source = source.replace(new RegExp(`gl_TexCoord\\[${i}\\]`, "g"), `v_texCoord${i}`);
          if (source != old) {
            source = "varying vec4 v_texCoord" + i + ";   \n" + source;
          }
        }
        if (source.includes("gl_Color")) {
          source = "varying vec4 v_color; \n" + source.replace(/gl_Color/g, "v_color");
        }
        if (source.includes("gl_Fog.color")) {
          source = "uniform vec4 u_fogColor;   \n" + source.replace(/gl_Fog.color/g, "u_fogColor");
        }
        if (source.includes("gl_Fog.end")) {
          source = "uniform float u_fogEnd;   \n" + source.replace(/gl_Fog.end/g, "u_fogEnd");
        }
        if (source.includes("gl_Fog.scale")) {
          source = "uniform float u_fogScale;   \n" + source.replace(/gl_Fog.scale/g, "u_fogScale");
        }
        if (source.includes("gl_Fog.density")) {
          source = "uniform float u_fogDensity;   \n" + source.replace(/gl_Fog.density/g, "u_fogDensity");
        }
        if (source.includes("gl_FogFragCoord")) {
          source = "varying float v_fogFragCoord;   \n" + source.replace(/gl_FogFragCoord/g, "v_fogFragCoord");
        }
        source = ensurePrecision(source);
      }
      GLctx.shaderSource(GL.shaders[shader], source);
    };
    var orig_glCompileShader = _glCompileShader;
    _glCompileShader = _emscripten_glCompileShader = shader => {
      GLctx.compileShader(GL.shaders[shader]);
    };
    GL.programShaders = {};
    var orig_glAttachShader = _glAttachShader;
    _glAttachShader = _emscripten_glAttachShader = (program, shader) => {
      GL.programShaders[program] ||= [];
      GL.programShaders[program].push(shader);
      orig_glAttachShader(program, shader);
    };
    var orig_glDetachShader = _glDetachShader;
    _glDetachShader = _emscripten_glDetachShader = (program, shader) => {
      var programShader = GL.programShaders[program];
      if (!programShader) {
        err(`WARNING: _glDetachShader received invalid program: ${program}`);
        return;
      }
      var index = programShader.indexOf(shader);
      programShader.splice(index, 1);
      orig_glDetachShader(program, shader);
    };
    var orig_glUseProgram = _glUseProgram;
    _glUseProgram = _emscripten_glUseProgram = program => {
      if (GL.currProgram != program) {
        GLImmediate.currentRenderer = null;
        // This changes the FFP emulation shader program, need to recompute that.
        GL.currProgram = program;
        GLImmediate.fixedFunctionProgram = 0;
        orig_glUseProgram(program);
      }
    };
    var orig_glDeleteProgram = _glDeleteProgram;
    _glDeleteProgram = _emscripten_glDeleteProgram = program => {
      orig_glDeleteProgram(program);
      if (program == GL.currProgram) {
        GLImmediate.currentRenderer = null;
        // This changes the FFP emulation shader program, need to recompute that.
        GL.currProgram = 0;
      }
    };
    // If attribute 0 was not bound, bind it to 0 for WebGL performance reasons. Track if 0 is free for that.
    var zeroUsedPrograms = {};
    var orig_glBindAttribLocation = _glBindAttribLocation;
    _glBindAttribLocation = _emscripten_glBindAttribLocation = (program, index, name) => {
      if (index == 0) zeroUsedPrograms[program] = true;
      orig_glBindAttribLocation(program, index, name);
    };
    var orig_glLinkProgram = _glLinkProgram;
    _glLinkProgram = _emscripten_glLinkProgram = program => {
      if (!(program in zeroUsedPrograms)) {
        GLctx.bindAttribLocation(GL.programs[program], 0, "a_position");
      }
      orig_glLinkProgram(program);
    };
    var orig_glBindBuffer = _glBindBuffer;
    _glBindBuffer = _emscripten_glBindBuffer = (target, buffer) => {
      orig_glBindBuffer(target, buffer);
      if (target == GLctx.ARRAY_BUFFER) {
        if (GLEmulation.currentVao) {
          GLEmulation.currentVao.arrayBuffer = buffer;
        }
      } else if (target == GLctx.ELEMENT_ARRAY_BUFFER) {
        if (GLEmulation.currentVao) GLEmulation.currentVao.elementArrayBuffer = buffer;
      }
    };
    var orig_glGetFloatv = _glGetFloatv;
    _glGetFloatv = _emscripten_glGetFloatv = (pname, params) => {
      if (pname == GL_MODELVIEW_MATRIX) {
        (growMemViews(), HEAPF32).set(GLImmediate.matrix[0], ((params) >> 2));
      } else if (pname == GL_PROJECTION_MATRIX) {
        (growMemViews(), HEAPF32).set(GLImmediate.matrix[1], ((params) >> 2));
      } else if (pname == GL_TEXTURE_MATRIX) {
        (growMemViews(), HEAPF32).set(GLImmediate.matrix[2 + GLImmediate.clientActiveTexture], ((params) >> 2));
      } else if (pname == GL_FOG_COLOR) {
        (growMemViews(), HEAPF32).set(GLEmulation.fogColor, ((params) >> 2));
      } else if (pname == GL_FOG_START) {
        (growMemViews(), HEAPF32)[((params) >> 2)] = GLEmulation.fogStart;
      } else if (pname == GL_FOG_END) {
        (growMemViews(), HEAPF32)[((params) >> 2)] = GLEmulation.fogEnd;
      } else if (pname == GL_FOG_DENSITY) {
        (growMemViews(), HEAPF32)[((params) >> 2)] = GLEmulation.fogDensity;
      } else if (pname == GL_FOG_MODE) {
        (growMemViews(), HEAPF32)[((params) >> 2)] = GLEmulation.fogMode;
      } else if (pname == GL_LIGHT_MODEL_AMBIENT) {
        (growMemViews(), HEAPF32)[((params) >> 2)] = GLEmulation.lightModelAmbient[0];
        (growMemViews(), HEAPF32)[(((params) + (4)) >> 2)] = GLEmulation.lightModelAmbient[1];
        (growMemViews(), HEAPF32)[(((params) + (8)) >> 2)] = GLEmulation.lightModelAmbient[2];
        (growMemViews(), HEAPF32)[(((params) + (12)) >> 2)] = GLEmulation.lightModelAmbient[3];
      } else if (pname == GL_ALPHA_TEST_REF) {
        (growMemViews(), HEAPF32)[((params) >> 2)] = GLEmulation.alphaTestRef;
      } else {
        orig_glGetFloatv(pname, params);
      }
    };
    var orig_glHint = _glHint;
    _glHint = _emscripten_glHint = (target, mode) => {
      if (target == GL_TEXTURE_COMPRESSION_HINT) {
        return;
      }
      orig_glHint(target, mode);
    };
    var orig_glEnableVertexAttribArray = _glEnableVertexAttribArray;
    _glEnableVertexAttribArray = _emscripten_glEnableVertexAttribArray = index => {
      orig_glEnableVertexAttribArray(index);
      GLEmulation.enabledVertexAttribArrays[index] = 1;
      if (GLEmulation.currentVao) GLEmulation.currentVao.enabledVertexAttribArrays[index] = 1;
    };
    var orig_glDisableVertexAttribArray = _glDisableVertexAttribArray;
    _glDisableVertexAttribArray = _emscripten_glDisableVertexAttribArray = index => {
      orig_glDisableVertexAttribArray(index);
      delete GLEmulation.enabledVertexAttribArrays[index];
      if (GLEmulation.currentVao) delete GLEmulation.currentVao.enabledVertexAttribArrays[index];
    };
    var orig_glVertexAttribPointer = _glVertexAttribPointer;
    _glVertexAttribPointer = _emscripten_glVertexAttribPointer = (index, size, type, normalized, stride, pointer) => {
      orig_glVertexAttribPointer(index, size, type, normalized, stride, pointer);
      if (GLEmulation.currentVao) {
        // TODO: avoid object creation here? likely not hot though
        GLEmulation.currentVao.vertexAttribPointers[index] = [ index, size, type, normalized, stride, pointer ];
      }
    };
  },
  getAttributeFromCapability(cap) {
    var attrib = null;
    switch (cap) {
     case GL_TEXTURE_2D:
     // XXX not according to spec, and not in desktop GL, but works in some GLES1.x apparently, so support it
      // Fall through:
      case GL_TEXTURE_COORD_ARRAY:
      attrib = GL_IMMEDIATE_TEXTURE0 + GLImmediate.clientActiveTexture;
      break;

     case GL_VERTEX_ARRAY:
      attrib = GL_IMMEDIATE_VERTEX;
      break;

     case GL_NORMAL_ARRAY:
      attrib = GL_IMMEDIATE_NORMAL;
      break;

     case GL_COLOR_ARRAY:
      attrib = GL_IMMEDIATE_COLOR;
      break;
    }
    return attrib;
  }
};

const GL_DYNAMIC_DRAW = 35048;

const GL_FRAGMENT_SHADER = 35632;

const GL_INVALID_OPERATION = 1282;

const GL_NUM_TEMP_VERTEX_BUFFERS_PER_SIZE = 64;

const GL_SHADER_TYPE = 35663;

const GL_STATIC_DRAW = 35044;

var registerPreMainLoop = f => {
  // Does nothing unless $MainLoop is included/used.
  typeof MainLoop !== "undefined" && MainLoop.preMainLoop.push(f);
};

var webgl_enable_ANGLE_instanced_arrays = ctx => {
  // Extension available in WebGL 1 from Firefox 26 and Google Chrome 30 onwards. Core feature in WebGL 2.
  var ext = ctx.getExtension("ANGLE_instanced_arrays");
  // Because this extension is a core function in WebGL 2, assign the extension entry points in place of
  // where the core functions will reside in WebGL 2. This way the calling code can call these without
  // having to dynamically branch depending if running against WebGL 1 or WebGL 2.
  if (ext) {
    ctx["vertexAttribDivisor"] = (index, divisor) => ext["vertexAttribDivisorANGLE"](index, divisor);
    ctx["drawArraysInstanced"] = (mode, first, count, primcount) => ext["drawArraysInstancedANGLE"](mode, first, count, primcount);
    ctx["drawElementsInstanced"] = (mode, count, type, indices, primcount) => ext["drawElementsInstancedANGLE"](mode, count, type, indices, primcount);
    return 1;
  }
};

var webgl_enable_EXT_clip_control = ctx => !!(ctx.extClipControl = ctx.getExtension("EXT_clip_control"));

var webgl_enable_EXT_polygon_offset_clamp = ctx => !!(ctx.extPolygonOffsetClamp = ctx.getExtension("EXT_polygon_offset_clamp"));

var webgl_enable_OES_vertex_array_object = ctx => {
  // Extension available in WebGL 1 from Firefox 25 and WebKit 536.28/desktop Safari 6.0.3 onwards. Core feature in WebGL 2.
  var ext = ctx.getExtension("OES_vertex_array_object");
  if (ext) {
    ctx["createVertexArray"] = () => ext["createVertexArrayOES"]();
    ctx["deleteVertexArray"] = vao => ext["deleteVertexArrayOES"](vao);
    ctx["bindVertexArray"] = vao => ext["bindVertexArrayOES"](vao);
    ctx["isVertexArray"] = vao => ext["isVertexArrayOES"](vao);
    return 1;
  }
};

var webgl_enable_WEBGL_draw_buffers = ctx => {
  // Extension available in WebGL 1 from Firefox 28 onwards. Core feature in WebGL 2.
  var ext = ctx.getExtension("WEBGL_draw_buffers");
  if (ext) {
    ctx["drawBuffers"] = (n, bufs) => ext["drawBuffersWEBGL"](n, bufs);
    return 1;
  }
};

var webgl_enable_WEBGL_multi_draw = ctx => // Closure is expected to be allowed to minify the '.multiDrawWebgl' property, so not accessing it quoted.
!!(ctx.multiDrawWebgl = ctx.getExtension("WEBGL_multi_draw"));

var webgl_enable_WEBGL_polygon_mode = ctx => !!(ctx.webglPolygonMode = ctx.getExtension("WEBGL_polygon_mode"));

var GL = {
  counter: 1,
  buffers: [],
  programs: [],
  framebuffers: [],
  renderbuffers: [],
  textures: [],
  shaders: [],
  vaos: [],
  contexts: {},
  offscreenCanvases: {},
  queries: [],
  byteSizeByTypeRoot: 5120,
  byteSizeByType: [ 1, 1, 2, 2, 4, 4, 4, 2, 3, 4, 8 ],
  stringCache: {},
  unpackAlignment: 4,
  unpackRowLength: 0,
  recordError: errorCode => {
    if (!GL.lastError) {
      GL.lastError = errorCode;
    }
  },
  getNewId: table => {
    var ret = GL.counter++;
    for (var i = table.length; i < ret; i++) {
      table[i] = null;
    }
    return ret;
  },
  genObject: (n, buffers, createFunction, objectTable) => {
    for (var i = 0; i < n; i++) {
      var buffer = GLctx[createFunction]();
      var id = buffer && GL.getNewId(objectTable);
      if (buffer) {
        buffer.name = id;
        objectTable[id] = buffer;
      } else {
        GL.recordError(GL_INVALID_OPERATION);
      }
      (growMemViews(), HEAP32)[(((buffers) + (i * 4)) >> 2)] = id;
    }
  },
  log2ceilLookup: i => 32 - Math.clz32(i ? i - 1 : 0),
  generateTempBuffers: (quads, context) => {
    var largestIndex = GL.log2ceilLookup(GL_MAX_TEMP_BUFFER_SIZE);
    context.tempVertexBufferCounters1 = [];
    context.tempVertexBufferCounters2 = [];
    context.tempVertexBufferCounters1.length = context.tempVertexBufferCounters2.length = largestIndex + 1;
    context.tempVertexBuffers1 = [];
    context.tempVertexBuffers2 = [];
    context.tempVertexBuffers1.length = context.tempVertexBuffers2.length = largestIndex + 1;
    context.tempIndexBuffers = [];
    context.tempIndexBuffers.length = largestIndex + 1;
    for (var i = 0; i <= largestIndex; ++i) {
      context.tempIndexBuffers[i] = null;
      // Created on-demand
      context.tempVertexBufferCounters1[i] = context.tempVertexBufferCounters2[i] = 0;
      var ringbufferLength = GL_NUM_TEMP_VERTEX_BUFFERS_PER_SIZE;
      context.tempVertexBuffers1[i] = [];
      context.tempVertexBuffers2[i] = [];
      var ringbuffer1 = context.tempVertexBuffers1[i];
      var ringbuffer2 = context.tempVertexBuffers2[i];
      ringbuffer1.length = ringbuffer2.length = ringbufferLength;
      for (var j = 0; j < ringbufferLength; ++j) {
        ringbuffer1[j] = ringbuffer2[j] = null;
      }
    }
    if (quads) {
      // GL_QUAD indexes can be precalculated
      context.tempQuadIndexBuffer = GLctx.createBuffer();
      context.GLctx.bindBuffer(GL_ELEMENT_ARRAY_BUFFER, context.tempQuadIndexBuffer);
      var numIndexes = GL_MAX_TEMP_BUFFER_SIZE >> 1;
      var quadIndexes = new Uint16Array(numIndexes);
      var i = 0, v = 0;
      while (1) {
        quadIndexes[i++] = v;
        if (i >= numIndexes) break;
        quadIndexes[i++] = v + 1;
        if (i >= numIndexes) break;
        quadIndexes[i++] = v + 2;
        if (i >= numIndexes) break;
        quadIndexes[i++] = v;
        if (i >= numIndexes) break;
        quadIndexes[i++] = v + 2;
        if (i >= numIndexes) break;
        quadIndexes[i++] = v + 3;
        if (i >= numIndexes) break;
        v += 4;
      }
      context.GLctx.bufferData(GL_ELEMENT_ARRAY_BUFFER, quadIndexes, GL_STATIC_DRAW);
      context.GLctx.bindBuffer(GL_ELEMENT_ARRAY_BUFFER, null);
    }
  },
  getTempVertexBuffer: sizeBytes => {
    var idx = GL.log2ceilLookup(sizeBytes);
    var ringbuffer = GL.currentContext.tempVertexBuffers1[idx];
    var nextFreeBufferIndex = GL.currentContext.tempVertexBufferCounters1[idx];
    GL.currentContext.tempVertexBufferCounters1[idx] = (GL.currentContext.tempVertexBufferCounters1[idx] + 1) & (GL_NUM_TEMP_VERTEX_BUFFERS_PER_SIZE - 1);
    var vbo = ringbuffer[nextFreeBufferIndex];
    if (vbo) {
      return vbo;
    }
    var prevVBO = GLctx.getParameter(GL_ARRAY_BUFFER_BINDING);
    ringbuffer[nextFreeBufferIndex] = GLctx.createBuffer();
    GLctx.bindBuffer(GL_ARRAY_BUFFER, ringbuffer[nextFreeBufferIndex]);
    GLctx.bufferData(GL_ARRAY_BUFFER, 1 << idx, GL_DYNAMIC_DRAW);
    GLctx.bindBuffer(GL_ARRAY_BUFFER, prevVBO);
    return ringbuffer[nextFreeBufferIndex];
  },
  getTempIndexBuffer: sizeBytes => {
    var idx = GL.log2ceilLookup(sizeBytes);
    var ibo = GL.currentContext.tempIndexBuffers[idx];
    if (ibo) {
      return ibo;
    }
    var prevIBO = GLctx.getParameter(GL_ELEMENT_ARRAY_BUFFER_BINDING);
    GL.currentContext.tempIndexBuffers[idx] = GLctx.createBuffer();
    GLctx.bindBuffer(GL_ELEMENT_ARRAY_BUFFER, GL.currentContext.tempIndexBuffers[idx]);
    GLctx.bufferData(GL_ELEMENT_ARRAY_BUFFER, 1 << idx, GL_DYNAMIC_DRAW);
    GLctx.bindBuffer(GL_ELEMENT_ARRAY_BUFFER, prevIBO);
    return GL.currentContext.tempIndexBuffers[idx];
  },
  newRenderingFrameStarted: () => {
    if (!GL.currentContext) {
      return;
    }
    var vb = GL.currentContext.tempVertexBuffers1;
    GL.currentContext.tempVertexBuffers1 = GL.currentContext.tempVertexBuffers2;
    GL.currentContext.tempVertexBuffers2 = vb;
    vb = GL.currentContext.tempVertexBufferCounters1;
    GL.currentContext.tempVertexBufferCounters1 = GL.currentContext.tempVertexBufferCounters2;
    GL.currentContext.tempVertexBufferCounters2 = vb;
    var largestIndex = GL.log2ceilLookup(GL_MAX_TEMP_BUFFER_SIZE);
    for (var i = 0; i <= largestIndex; ++i) {
      GL.currentContext.tempVertexBufferCounters1[i] = 0;
    }
  },
  getSource: (shader, count, string, length) => {
    var source = "";
    for (var i = 0; i < count; ++i) {
      var len = length ? (growMemViews(), HEAPU32)[(((length) + (i * 4)) >> 2)] : undefined;
      source += UTF8ToString((growMemViews(), HEAPU32)[(((string) + (i * 4)) >> 2)], len);
    }
    // Let's see if we need to enable the standard derivatives extension
    var type = GLctx.getShaderParameter(GL.shaders[shader], GL_SHADER_TYPE);
    if (type == GL_FRAGMENT_SHADER) {
      if (GLEmulation.findToken(source, "dFdx") || GLEmulation.findToken(source, "dFdy") || GLEmulation.findToken(source, "fwidth")) {
        source = "#extension GL_OES_standard_derivatives : enable\n" + source;
        var extension = GLctx.getExtension("OES_standard_derivatives");
      }
    }
    return source;
  },
  createContext: (/** @type {HTMLCanvasElement} */ canvas, webGLContextAttributes) => {
    // BUG: Workaround Safari WebGL issue: After successfully acquiring WebGL
    // context on a canvas, calling .getContext() will always return that
    // context independent of which 'webgl' or 'webgl2'
    // context version was passed. See:
    //   https://webkit.org/b/222758
    // and:
    //   https://github.com/emscripten-core/emscripten/issues/13295.
    // TODO: Once the bug is fixed and shipped in Safari, adjust the Safari
    // version field in above check.
    if (!canvas.getContextSafariWebGL2Fixed) {
      canvas.getContextSafariWebGL2Fixed = canvas.getContext;
      /** @type {function(this:HTMLCanvasElement, string, (Object|null)=): (RenderingContext|null)} */ function fixedGetContext(ver, attrs) {
        var gl = canvas.getContextSafariWebGL2Fixed(ver, attrs);
        return ((ver == "webgl") == (gl instanceof WebGLRenderingContext)) ? gl : null;
      }
      canvas.getContext = fixedGetContext;
    }
    var ctx = canvas.getContext("webgl", webGLContextAttributes);
    if (!ctx) return 0;
    var handle = GL.registerContext(ctx, webGLContextAttributes);
    return handle;
  },
  registerContext: (ctx, webGLContextAttributes) => {
    // with pthreads a context is a location in memory with some synchronized
    // data between threads
    var handle = _malloc(8);
    (growMemViews(), HEAPU32)[(((handle) + (4)) >> 2)] = _pthread_self();
    // the thread pointer of the thread that owns the control of the context
    var context = {
      handle,
      attributes: webGLContextAttributes,
      version: webGLContextAttributes.majorVersion,
      GLctx: ctx
    };
    // Store the created context object so that we can access the context
    // given a canvas without having to pass the parameters again.
    if (ctx.canvas) ctx.canvas.GLctxObject = context;
    GL.contexts[handle] = context;
    if (typeof webGLContextAttributes.enableExtensionsByDefault === "undefined" || webGLContextAttributes.enableExtensionsByDefault) {
      GL.initExtensions(context);
    }
    return handle;
  },
  makeContextCurrent: contextHandle => {
    // Active Emscripten GL layer context object.
    GL.currentContext = GL.contexts[contextHandle];
    // Active WebGL context object.
    Module["ctx"] = GLctx = GL.currentContext?.GLctx;
    return !(contextHandle && !GLctx);
  },
  getContext: contextHandle => GL.contexts[contextHandle],
  deleteContext: contextHandle => {
    if (GL.currentContext === GL.contexts[contextHandle]) {
      GL.currentContext = null;
    }
    if (typeof JSEvents === "object") {
      // Release all JS event handlers on the DOM element that the GL context is
      // associated with since the context is now deleted.
      JSEvents.removeAllHandlersOnTarget(GL.contexts[contextHandle].GLctx.canvas);
    }
    // Make sure the canvas object no longer refers to the context object so
    // there are no GC surprises.
    if (GL.contexts[contextHandle]?.GLctx.canvas) {
      GL.contexts[contextHandle].GLctx.canvas.GLctxObject = undefined;
    }
    _free(GL.contexts[contextHandle].handle);
    GL.contexts[contextHandle] = null;
  },
  initExtensions: context => {
    // If this function is called without a specific context object, init the
    // extensions of the currently active context.
    context ||= GL.currentContext;
    if (context.initExtensionsDone) return;
    context.initExtensionsDone = true;
    var gl = context.GLctx;
    // Detect the presence of a few extensions manually, since the GL interop
    // layer itself will need to know if they exist.
    context.compressionExt = gl.getExtension("WEBGL_compressed_texture_s3tc");
    context.anisotropicExt = gl.getExtension("EXT_texture_filter_anisotropic");
    // Extensions that are available in both WebGL 1 and WebGL 2
    webgl_enable_WEBGL_multi_draw(gl);
    webgl_enable_EXT_polygon_offset_clamp(gl);
    webgl_enable_EXT_clip_control(gl);
    webgl_enable_WEBGL_polygon_mode(gl);
    // Extensions that are only available in WebGL 1 (the calls will be no-ops
    // if called on a WebGL 2 context active)
    webgl_enable_ANGLE_instanced_arrays(gl);
    webgl_enable_OES_vertex_array_object(gl);
    webgl_enable_WEBGL_draw_buffers(gl);
    {
      gl.disjointTimerQueryExt = gl.getExtension("EXT_disjoint_timer_query");
    }
    for (var ext of getEmscriptenSupportedExtensions(gl)) {
      // WEBGL_lose_context, WEBGL_debug_renderer_info and WEBGL_debug_shaders
      // are not enabled by default.
      if (!ext.includes("lose_context") && !ext.includes("debug")) {
        // Call .getExtension() to enable that extension permanently.
        gl.getExtension(ext);
      }
    }
  }
};

function _SDL_SetVideoMode(width, height, depth, flags) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(13, 0, 1, width, height, depth, flags);
  var canvas = Browser.getCanvas();
  [ "touchstart", "touchend", "touchmove", "mousedown", "mouseup", "mousemove", "mousewheel", "wheel", "mouseout", "DOMMouseScroll" ].forEach(e => canvas.addEventListener(e, SDL.receiveEvent, true));
  // (0,0) means 'use fullscreen' in native; in Emscripten, use the current canvas size.
  if (width == 0 && height == 0) {
    ({width, height} = canvas);
  }
  if (!SDL.addedResizeListener) {
    SDL.addedResizeListener = true;
    Browser.resizeListeners.push((w, h) => {
      if (!SDL.settingVideoMode) {
        SDL.receiveEvent({
          type: "resize",
          w,
          h
        });
      }
    });
  }
  SDL.settingVideoMode = true;
  // SetVideoMode itself should not trigger resize events
  Browser.setCanvasSize(width, height);
  SDL.settingVideoMode = false;
  // Free the old surface first if there is one
  if (SDL.screen) {
    SDL.freeSurface(SDL.screen);
  }
  if (SDL.GL) flags = flags | SDL_OPENGL;
  // if we are using GL, then later calls to SetVideoMode may not mention GL, but we do need it. Once in GL mode, we never leave it.
  SDL.screen = SDL.makeSurface(width, height, flags, true, "screen");
  return SDL.screen;
}

function _SDL_SetWindowFullscreen(window, fullscreen) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(14, 0, 1, window, fullscreen);
  if (Browser.isFullscreen) {
    Browser.getCanvas().exitFullscreen();
    return 1;
  }
  return 0;
}

function _SDL_SetWindowPosition(...args) {
  abort("missing function: SDL_SetWindowPosition");
}

_SDL_SetWindowPosition.stub = true;

function _SDL_SetWindowSize(...args) {
  abort("missing function: SDL_SetWindowSize");
}

_SDL_SetWindowSize.stub = true;

function _emscripten_set_window_title(title) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(16, 0, 1, title);
  return document.title = UTF8ToString(title);
}

function _SDL_WM_SetCaption(title, icon) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(15, 0, 1, title, icon);
  if (title) {
    _emscripten_set_window_title(title);
  }
  icon &&= UTF8ToString(icon);
}

var ___assert_fail = (condition, filename, line, func) => abort(`Assertion failed: ${UTF8ToString(condition)}, at: ` + [ filename ? UTF8ToString(filename) : "unknown filename", line, func ? UTF8ToString(func) : "unknown function" ]);

class ExceptionInfo {
  // excPtr - Thrown object pointer to wrap. Metadata pointer is calculated from it.
  constructor(excPtr) {
    this.excPtr = excPtr;
    this.ptr = excPtr - 24;
  }
  set_type(type) {
    (growMemViews(), HEAPU32)[(((this.ptr) + (4)) >> 2)] = type;
  }
  get_type() {
    return (growMemViews(), HEAPU32)[(((this.ptr) + (4)) >> 2)];
  }
  set_destructor(destructor) {
    (growMemViews(), HEAPU32)[(((this.ptr) + (8)) >> 2)] = destructor;
  }
  get_destructor() {
    return (growMemViews(), HEAPU32)[(((this.ptr) + (8)) >> 2)];
  }
  set_caught(caught) {
    caught = caught ? 1 : 0;
    (growMemViews(), HEAP8)[(this.ptr) + (12)] = caught;
  }
  get_caught() {
    return (growMemViews(), HEAP8)[(this.ptr) + (12)] != 0;
  }
  set_rethrown(rethrown) {
    rethrown = rethrown ? 1 : 0;
    (growMemViews(), HEAP8)[(this.ptr) + (13)] = rethrown;
  }
  get_rethrown() {
    return (growMemViews(), HEAP8)[(this.ptr) + (13)] != 0;
  }
  // Initialize native structure fields. Should be called once after allocated.
  init(type, destructor) {
    this.set_adjusted_ptr(0);
    this.set_type(type);
    this.set_destructor(destructor);
  }
  set_adjusted_ptr(adjustedPtr) {
    (growMemViews(), HEAPU32)[(((this.ptr) + (16)) >> 2)] = adjustedPtr;
  }
  get_adjusted_ptr() {
    return (growMemViews(), HEAPU32)[(((this.ptr) + (16)) >> 2)];
  }
}

var uncaughtExceptionCount = 0;

var __Unwind_RaiseException = ex => {
  abort();
};

var ___cxa_throw = (ptr, type, destructor) => {
  var info = new ExceptionInfo(ptr);
  // Initialize ExceptionInfo content after it was allocated in __cxa_allocate_exception.
  info.init(type, destructor);
  uncaughtExceptionCount++;
  __Unwind_RaiseException(ptr);
};

function pthreadCreateProxied(pthread_ptr, attr, startRoutine, arg) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(17, 0, 1, pthread_ptr, attr, startRoutine, arg);
  return ___pthread_create_js(pthread_ptr, attr, startRoutine, arg);
}

var _emscripten_has_threading_support = () => !!globalThis.SharedArrayBuffer;

var ___pthread_create_js = (pthread_ptr, attr, startRoutine, arg) => {
  if (!_emscripten_has_threading_support()) {
    return EAGAIN;
  }
  // List of JS objects that will transfer ownership to the Worker hosting the thread
  var transferList = [];
  var error = 0;
  // Synchronously proxy the thread creation to main thread if possible. If we
  // need to transfer ownership of objects, then proxy asynchronously via
  // postMessage.
  if (ENVIRONMENT_IS_PTHREAD && (!transferList.length || error)) {
    return pthreadCreateProxied(pthread_ptr, attr, startRoutine, arg);
  }
  // If on the main thread, and accessing Canvas/OffscreenCanvas failed, abort
  // with the detected error.
  if (error) return error;
  var threadParams = {
    startRoutine,
    pthread_ptr,
    arg,
    transferList
  };
  if (ENVIRONMENT_IS_PTHREAD) {
    // The prepopulated pool of web workers that can host pthreads is stored
    // in the main JS thread. Therefore if a pthread is attempting to spawn a
    // new thread, the thread creation must be deferred to the main JS thread.
    threadParams.cmd = CMD_SPAWN_THREAD;
    postMessage(threadParams, transferList);
    // When we defer thread creation this way, we have no way to detect thread
    // creation synchronously today, so we have to assume success and return 0.
    return 0;
  }
  // We are the main thread, so we have the pthread warmup pool in this
  // thread and can fire off JS thread creation directly ourselves.
  return spawnThread(threadParams);
};

const EINVAL = 28;

const EACCES = 2;

const EBADF = 8;

const EBUSY = 10;

const EEXIST = 20;

const EFBIG = 22;

const EIO = 29;

const EISDIR = 31;

const ELOOP = 32;

const EMFILE = 33;

const EMLINK = 34;

const ENODEV = 43;

const ENOENT = 44;

const ENOMEM = 48;

const ENOSYS = 52;

const ENOTDIR = 54;

const ENOTEMPTY = 55;

const ENOTTY = 59;

const EPERM = 63;

const ESPIPE = 70;

const EXDEV = 75;

const FS_MAX_OPEN_FDS = 4096;

var FS_createDataFile = (...args) => FS.createDataFile(...args);

var FS_handledByPreloadPlugin = async (byteArray, fullname) => {
  // Ensure plugins are ready.
  if (typeof Browser !== "undefined") Browser.init();
  for (var plugin of preloadPlugins) {
    if (plugin["canHandle"](fullname)) {
      return plugin["handle"](byteArray, fullname);
    }
  }
  // If no plugin handled this file then return the original/unmodified
  // byteArray.
  return byteArray;
};

var PATH = {
  isAbs: path => path.charAt(0) === "/",
  splitPath: filename => {
    var splitPathRe = /^(\/?|)([\s\S]*?)((?:\.{1,2}|[^\/]+?|)(\.[^.\/]*|))(?:[\/]*)$/;
    return splitPathRe.exec(filename).slice(1);
  },
  normalizeArray: (parts, allowAboveRoot) => {
    // if the path tries to go above the root, `up` ends up > 0
    var up = 0;
    for (var i = parts.length - 1; i >= 0; i--) {
      var last = parts[i];
      if (last === ".") {
        parts.splice(i, 1);
      } else if (last === "..") {
        parts.splice(i, 1);
        up++;
      } else if (up) {
        parts.splice(i, 1);
        up--;
      }
    }
    // if the path is allowed to go above the root, restore leading ..s
    if (allowAboveRoot) {
      for (;up; up--) {
        parts.unshift("..");
      }
    }
    return parts;
  },
  normalize: path => {
    var isAbsolute = PATH.isAbs(path), trailingSlash = path.slice(-1) === "/";
    // Normalize the path
    path = PATH.normalizeArray(path.split("/").filter(p => !!p), !isAbsolute).join("/");
    if (!path && !isAbsolute) {
      path = ".";
    }
    if (path && trailingSlash) {
      path += "/";
    }
    return (isAbsolute ? "/" : "") + path;
  },
  dirname: path => {
    var result = PATH.splitPath(path), root = result[0], dir = result[1];
    if (!root && !dir) {
      // No dirname whatsoever
      return ".";
    }
    if (dir) {
      // It has a dirname, strip trailing slash
      dir = dir.slice(0, -1);
    }
    return root + dir;
  },
  basename: path => path && path.match(/([^\/]+|\/)\/*$/)[1],
  join: (...paths) => PATH.normalize(paths.join("/")),
  join2: (l, r) => PATH.normalize(l + "/" + r)
};

var PATH_FS = {
  resolve: (...args) => {
    var resolvedPath = "", resolvedAbsolute = false;
    for (var i = args.length - 1; i >= -1 && !resolvedAbsolute; i--) {
      var path = (i >= 0) ? args[i] : FS.cwd();
      // Skip empty and invalid entries
      if (typeof path !== "string") {
        throw new TypeError("Arguments to path.resolve must be strings");
      } else if (!path) {
        return "";
      }
      resolvedPath = path + "/" + resolvedPath;
      resolvedAbsolute = PATH.isAbs(path);
    }
    // At this point the path should be resolved to a full absolute path, but
    // handle relative paths to be safe (might happen when process.cwd() fails)
    resolvedPath = PATH.normalizeArray(resolvedPath.split("/").filter(p => !!p), !resolvedAbsolute).join("/");
    return ((resolvedAbsolute ? "/" : "") + resolvedPath) || ".";
  },
  relative: (from, to) => {
    from = PATH_FS.resolve(from).slice(1);
    to = PATH_FS.resolve(to).slice(1);
    function trim(arr) {
      var start = 0;
      for (;start < arr.length; start++) {
        if (arr[start] !== "") break;
      }
      var end = arr.length - 1;
      for (;end >= 0; end--) {
        if (arr[end] !== "") break;
      }
      if (start > end) return [];
      return arr.slice(start, end - start + 1);
    }
    var fromParts = trim(from.split("/"));
    var toParts = trim(to.split("/"));
    var length = Math.min(fromParts.length, toParts.length);
    var samePartsLength = length;
    for (var i = 0; i < length; i++) {
      if (fromParts[i] !== toParts[i]) {
        samePartsLength = i;
        break;
      }
    }
    var outputParts = [];
    for (var i = samePartsLength; i < fromParts.length; i++) {
      outputParts.push("..");
    }
    outputParts = outputParts.concat(toParts.slice(samePartsLength));
    return outputParts.join("/");
  }
};

var asyncLoad = async url => {
  var arrayBuffer = await readAsync(url);
  return new Uint8Array(arrayBuffer);
};

var getUniqueRunDependency = id => id;

var FS_preloadFile = async (parent, name, url, canRead = undefined, canWrite = undefined, dontCreateFile = undefined, canOwn = undefined, preFinish = undefined) => {
  // TODO we should allow people to just pass in a complete filename instead
  // of parent and name being that we just join them anyways
  var fullname = name ? PATH_FS.resolve(PATH.join2(parent, name)) : parent;
  var dep = getUniqueRunDependency(`cp ${fullname}`);
  // might have several active requests for the same fullname
  addRunDependency(dep);
  try {
    var byteArray = url;
    if (typeof url === "string") {
      byteArray = await asyncLoad(url);
    }
    byteArray = await FS_handledByPreloadPlugin(byteArray, fullname);
    preFinish?.();
    if (!dontCreateFile) {
      FS_createDataFile(parent, name, byteArray, canRead, canWrite, canOwn);
    }
  } finally {
    removeRunDependency(dep);
  }
};

var FS_createPreloadedFile = (parent, name, url, canRead = undefined, canWrite = undefined, onload = undefined, onerror = undefined, dontCreateFile = undefined, canOwn = undefined, preFinish = undefined) => {
  FS_preloadFile(parent, name, url, canRead, canWrite, dontCreateFile, canOwn, preFinish).then(onload).catch(onerror);
};

/** @type {function(string, boolean=, number=)} */ var intArrayFromString = (stringy, dontAddNull, length) => {
  var len = length > 0 ? length : lengthBytesUTF8(stringy) + 1;
  var u8array = new Array(len);
  var numBytesWritten = stringToUTF8Array(stringy, u8array, 0, u8array.length);
  if (dontAddNull) u8array.length = numBytesWritten;
  return u8array;
};

var FS_fileDataToTypedArray = data => {
  if (typeof data === "string") {
    data = intArrayFromString(data, true);
  }
  if (!data.subarray) {
    data = new Uint8Array(data);
  }
  return data;
};

const S_IRUGO = 292;

const S_IWUGO = 146;

const S_IXUGO = 73;

var FS_getMode = (canRead, canWrite) => {
  var mode = 0;
  if (canRead) mode |= S_IRUGO | S_IXUGO;
  if (canWrite) mode |= S_IWUGO;
  return mode;
};

const O_APPEND = 1024;

const O_CREAT = 64;

const O_RDONLY = 0;

const O_RDWR = 2;

const O_TRUNC = 512;

const O_WRONLY = 1;

var FS_modeStringToFlags = str => {
  if (typeof str !== "string") return str;
  var flagModes = {
    "r": O_RDONLY,
    "r+": O_RDWR,
    "w": O_TRUNC | O_CREAT | O_WRONLY,
    "w+": O_TRUNC | O_CREAT | O_RDWR,
    "a": O_APPEND | O_CREAT | O_WRONLY,
    "a+": O_APPEND | O_CREAT | O_RDWR
  };
  var flags = flagModes[str];
  if (typeof flags === "undefined") {
    throw new Error(`Unknown file open mode: ${str}`);
  }
  return flags;
};

const MAP_PRIVATE = 2;

const SEEK_CUR = 1;

const SEEK_END = 2;

const S_IFDIR = 16384;

const S_IFLNK = 40960;

const S_IRWXUGO = 511;

var mmapAlloc = size => {
  abort();
};

var MEMFS = {
  ops_table: null,
  mount(mount) {
    return MEMFS.createNode(null, "/", S_IFDIR | S_IRWXUGO, 0);
  },
  createNode(parent, name, mode, dev = undefined) {
    if (FS.isBlkdev(mode) || FS.isFIFO(mode)) {
      // not supported
      throw new FS.ErrnoError(EPERM);
    }
    MEMFS.ops_table ||= {
      dir: {
        node: {
          getattr: MEMFS.node_ops.getattr,
          setattr: MEMFS.node_ops.setattr,
          lookup: MEMFS.node_ops.lookup,
          mknod: MEMFS.node_ops.mknod,
          rename: MEMFS.node_ops.rename,
          unlink: MEMFS.node_ops.unlink,
          rmdir: MEMFS.node_ops.rmdir,
          readdir: MEMFS.node_ops.readdir,
          symlink: MEMFS.node_ops.symlink
        },
        stream: {
          llseek: MEMFS.stream_ops.llseek
        }
      },
      file: {
        node: {
          getattr: MEMFS.node_ops.getattr,
          setattr: MEMFS.node_ops.setattr
        },
        stream: {
          llseek: MEMFS.stream_ops.llseek,
          read: MEMFS.stream_ops.read,
          write: MEMFS.stream_ops.write,
          mmap: MEMFS.stream_ops.mmap,
          msync: MEMFS.stream_ops.msync
        }
      },
      link: {
        node: {
          getattr: MEMFS.node_ops.getattr,
          setattr: MEMFS.node_ops.setattr,
          readlink: MEMFS.node_ops.readlink
        },
        stream: {}
      },
      chrdev: {
        node: {
          getattr: MEMFS.node_ops.getattr,
          setattr: MEMFS.node_ops.setattr
        },
        stream: FS.chrdev_stream_ops
      }
    };
    var node = FS.createNode(parent, name, mode, dev);
    if (FS.isDir(node.mode)) {
      node.node_ops = MEMFS.ops_table.dir.node;
      node.stream_ops = MEMFS.ops_table.dir.stream;
      node.contents = {};
    } else if (FS.isFile(node.mode)) {
      node.node_ops = MEMFS.ops_table.file.node;
      node.stream_ops = MEMFS.ops_table.file.stream;
      // The actual number of bytes used in the typed array, as opposed to
      // contents.length which gives the whole capacity.
      node.usedBytes = 0;
      // The byte data of the file is stored in a typed array.
      // Note: typed arrays are not resizable like normal JS arrays are, so
      // there is a small penalty involved for appending file writes that
      // continuously grow a file similar to std::vector capacity vs used.
      node.contents = MEMFS.emptyFileContents ??= new Uint8Array(0);
    } else if (FS.isLink(node.mode)) {
      node.node_ops = MEMFS.ops_table.link.node;
      node.stream_ops = MEMFS.ops_table.link.stream;
    } else if (FS.isChrdev(node.mode)) {
      node.node_ops = MEMFS.ops_table.chrdev.node;
      node.stream_ops = MEMFS.ops_table.chrdev.stream;
    }
    node.atime = node.mtime = node.ctime = Date.now();
    // add the new node to the parent
    if (parent) {
      parent.contents[name] = node;
      parent.atime = parent.mtime = parent.ctime = node.atime;
    }
    return node;
  },
  getFileDataAsTypedArray(node) {
    return node.contents.subarray(0, node.usedBytes);
  },
  expandFileStorage(node, newCapacity) {
    var prevCapacity = node.contents.length;
    if (prevCapacity >= newCapacity) return;
    // No need to expand, the storage was already large enough.
    // Don't expand strictly to the given requested limit if it's only a very
    // small increase, but instead geometrically grow capacity.
    // For small filesizes (<1MB), perform size*2 geometric increase, but for
    // large sizes, do a much more conservative size*1.125 increase to avoid
    // overshooting the allocation cap by a very large margin.
    const CAPACITY_DOUBLING_MAX = 1024 * 1024;
    newCapacity = Math.max(newCapacity, (prevCapacity * (prevCapacity < CAPACITY_DOUBLING_MAX ? 2 : 1.125)) >>> 0);
    if (prevCapacity) newCapacity = Math.max(newCapacity, 256);
    // At minimum allocate 256b for each file when expanding.
    var oldContents = MEMFS.getFileDataAsTypedArray(node);
    node.contents = new Uint8Array(newCapacity);
    // Allocate new storage.
    node.contents.set(oldContents);
  },
  resizeFileStorage(node, newSize) {
    if (node.usedBytes == newSize) return;
    var oldContents = node.contents;
    node.contents = new Uint8Array(newSize);
    // Allocate new storage.
    node.contents.set(oldContents.subarray(0, Math.min(newSize, node.usedBytes)));
    // Copy old data over to the new storage.
    node.usedBytes = newSize;
  },
  node_ops: {
    getattr(node) {
      var attr = {};
      // device numbers reuse inode numbers.
      attr.dev = FS.isChrdev(node.mode) ? node.id : 1;
      attr.ino = node.id;
      attr.mode = node.mode;
      attr.nlink = 1;
      attr.uid = 0;
      attr.gid = 0;
      attr.rdev = node.rdev;
      if (FS.isDir(node.mode)) {
        attr.size = 4096;
      } else if (FS.isFile(node.mode)) {
        attr.size = node.usedBytes;
      } else if (FS.isLink(node.mode)) {
        attr.size = node.link.length;
      } else {
        attr.size = 0;
      }
      attr.atime = new Date(node.atime);
      attr.mtime = new Date(node.mtime);
      attr.ctime = new Date(node.ctime);
      // NOTE: In our implementation, st_blocks = Math.ceil(st_size/st_blksize),
      //       but this is not required by the standard.
      attr.blksize = 4096;
      attr.blocks = Math.ceil(attr.size / attr.blksize);
      return attr;
    },
    setattr(node, attr) {
      for (const key of [ "mode", "atime", "mtime", "ctime" ]) {
        if (attr[key] != null) {
          node[key] = attr[key];
        }
      }
      if (attr.size !== undefined) {
        MEMFS.resizeFileStorage(node, attr.size);
      }
    },
    lookup(parent, name) {
      // This error may happen quite a bit. To avoid overhead we reuse it (and
      // suffer a lack of stack info).
      if (!MEMFS.doesNotExistError) {
        MEMFS.doesNotExistError = new FS.ErrnoError(ENOENT);
        /** @suppress {checkTypes} */ MEMFS.doesNotExistError.stack = "<generic error, no stack>";
      }
      throw MEMFS.doesNotExistError;
    },
    mknod(parent, name, mode, dev = undefined) {
      return MEMFS.createNode(parent, name, mode, dev);
    },
    rename(old_node, new_dir, new_name) {
      var new_node;
      try {
        new_node = FS.lookupNode(new_dir, new_name);
      } catch (e) {}
      if (new_node && FS.isDir(old_node.mode)) {
        // if we're overwriting a directory at new_name, make sure it's empty.
        for (var i in new_node.contents) {
          throw new FS.ErrnoError(ENOTEMPTY);
        }
      }
      // do the internal rewiring
      delete old_node.parent.contents[old_node.name];
      new_dir.contents[new_name] = old_node;
      old_node.name = new_name;
      new_dir.ctime = new_dir.mtime = old_node.parent.ctime = old_node.parent.mtime = Date.now();
    },
    unlink(parent, name) {
      delete parent.contents[name];
      parent.ctime = parent.mtime = Date.now();
    },
    rmdir(parent, name) {
      var node = FS.lookupNode(parent, name);
      for (var i in node.contents) {
        throw new FS.ErrnoError(ENOTEMPTY);
      }
      delete parent.contents[name];
      parent.ctime = parent.mtime = Date.now();
    },
    readdir(node) {
      return [ ".", "..", ...Object.keys(node.contents) ];
    },
    symlink(parent, newname, oldpath) {
      var node = MEMFS.createNode(parent, newname, S_IRWXUGO | S_IFLNK, 0);
      node.link = oldpath;
      return node;
    },
    readlink(node) {
      if (!FS.isLink(node.mode)) {
        throw new FS.ErrnoError(EINVAL);
      }
      return node.link;
    }
  },
  stream_ops: {
    read(stream, buffer, offset, length, position) {
      var contents = stream.node.contents;
      if (position >= stream.node.usedBytes) return 0;
      var size = Math.min(stream.node.usedBytes - position, length);
      buffer.set(contents.subarray(position, position + size), offset);
      return size;
    },
    write(stream, buffer, offset, length, position, canOwn) {
      // If the buffer is located in main memory (HEAP), and if
      // memory can grow, we can't hold on to references of the
      // memory buffer, as they may get invalidated. That means we
      // need to copy its contents.
      if (buffer.buffer === (growMemViews(), HEAP8).buffer) {
        canOwn = false;
      }
      if (!length) return 0;
      var node = stream.node;
      node.mtime = node.ctime = Date.now();
      if (canOwn) {
        node.contents = buffer.subarray(offset, offset + length);
        node.usedBytes = length;
      } else if (!node.usedBytes && !position) {
        // If this is a simple first write to an empty file, do a fast set since we don't need to care about old data.
        node.contents = buffer.slice(offset, offset + length);
        node.usedBytes = length;
      } else {
        MEMFS.expandFileStorage(node, position + length);
        // Use typed array write which is available.
        node.contents.set(buffer.subarray(offset, offset + length), position);
        node.usedBytes = Math.max(node.usedBytes, position + length);
      }
      return length;
    },
    llseek(stream, offset, whence) {
      var position = offset;
      if (whence === SEEK_CUR) {
        position += stream.position;
      } else if (whence === SEEK_END) {
        if (FS.isFile(stream.node.mode)) {
          position += stream.node.usedBytes;
        }
      }
      if (position < 0) {
        throw new FS.ErrnoError(EINVAL);
      }
      return position;
    },
    mmap(stream, length, position, prot, flags) {
      if (!FS.isFile(stream.node.mode)) {
        throw new FS.ErrnoError(ENODEV);
      }
      var ptr;
      var allocated;
      var contents = stream.node.contents;
      // Only make a new copy when MAP_PRIVATE is specified.
      if (!(flags & MAP_PRIVATE) && contents.buffer === (growMemViews(), HEAP8).buffer) {
        // We can't emulate MAP_SHARED when the file is not backed by the
        // buffer we're mapping to (e.g. the HEAP buffer).
        allocated = false;
        ptr = contents.byteOffset;
      } else {
        allocated = true;
        ptr = mmapAlloc(length);
        if (!ptr) {
          throw new FS.ErrnoError(ENOMEM);
        }
        if (contents) {
          // Try to avoid unnecessary slices.
          if (position > 0 || position + length < contents.length) {
            if (contents.subarray) {
              contents = contents.subarray(position, position + length);
            } else {
              contents = contents.slice(position, position + length);
            }
          }
          (growMemViews(), HEAP8).set(contents, ptr);
        }
      }
      return {
        ptr,
        allocated
      };
    },
    msync(stream, buffer, offset, length, mmapFlags) {
      MEMFS.stream_ops.write(stream, buffer, 0, length, offset, false);
      // should we check if bytesWritten and length are the same?
      return 0;
    }
  }
};

const NAME_MAX = 255;

const O_ACCMODE = 2097155;

const O_DIRECTORY = 65536;

const O_EXCL = 128;

const O_NOFOLLOW = 131072;

const POLLNVAL = 32;

const PROT_WRITE = 2;

const SEEK_SET = 0;

const SYMLOOP_MAX = 40;

const S_IALLUGO = 4095;

const S_IFBLK = 24576;

const S_IFCHR = 8192;

const S_IFIFO = 4096;

const S_IFMT = 61440;

const S_IFREG = 32768;

const S_IFSOCK = 49152;

const S_ISVTX = 512;

const B38400 = 15;

const CREAD = 128;

const CSIZE = 48;

const ECHO = 8;

const ECHOCTL = 512;

const ECHOE = 16;

const ECHOK = 32;

const ECHOKE = 2048;

const ENXIO = 60;

var FS_stdin_getChar_buffer = [];

var FS_stdin_getChar = () => {
  if (!FS_stdin_getChar_buffer.length) {
    var result = null;
    if (ENVIRONMENT_IS_NODE) {
      // we will read data by chunks of BUFSIZE
      var BUFSIZE = 256;
      var buf = Buffer.alloc(BUFSIZE);
      var bytesRead = 0;
      try {
        bytesRead = fs.readSync(process.stdin.fd, buf, 0, BUFSIZE);
      } catch (e) {
        // Cross-platform differences: on Windows, reading EOF throws an
        // exception, but on other OSes, reading EOF returns 0. Uniformize
        // behavior by treating the EOF exception to return 0.
        if (e.toString().includes("EOF")) bytesRead = 0; else throw e;
      }
      if (bytesRead > 0) {
        result = buf.toString("utf-8", 0, bytesRead);
      }
    } else if (globalThis.window?.prompt) {
      // Browser.
      result = window.prompt("Input: ");
      // returns null on cancel
      if (result !== null) {
        result += "\n";
      }
    } else {}
    if (!result) {
      return null;
    }
    FS_stdin_getChar_buffer = intArrayFromString(result, true);
  }
  return FS_stdin_getChar_buffer.shift();
};

const ICANON = 2;

const ICRNL = 256;

const IEXTEN = 32768;

const IMAXBEL = 8192;

const ISIG = 1;

const IUTF8 = 16384;

const IXON = 1024;

const ONLCR = 4;

const OPOST = 1;

var TTY = {
  ttys: [],
  init() {},
  shutdown() {},
  register(dev, ops) {
    TTY.ttys[dev] = {
      input: [],
      output: [],
      ops
    };
    FS.registerDevice(dev, TTY.stream_ops);
  },
  stream_ops: {
    open(stream) {
      var tty = TTY.ttys[stream.node.rdev];
      if (!tty) {
        throw new FS.ErrnoError(ENODEV);
      }
      stream.tty = tty;
      stream.seekable = false;
    },
    close(stream) {
      // flush any pending line data
      stream.tty.ops.fsync(stream.tty);
    },
    fsync(stream) {
      stream.tty.ops.fsync(stream.tty);
    },
    read(stream, buffer, offset, length, pos) {
      if (!stream.tty || !stream.tty.ops.get_char) {
        throw new FS.ErrnoError(ENXIO);
      }
      var bytesRead = 0;
      for (var i = 0; i < length; i++) {
        var result;
        try {
          result = stream.tty.ops.get_char(stream.tty);
        } catch (e) {
          throw new FS.ErrnoError(EIO);
        }
        if (result === undefined && !bytesRead) {
          throw new FS.ErrnoError(EAGAIN);
        }
        if (result === null || result === undefined) break;
        bytesRead++;
        buffer[offset + i] = result;
        // We currently only support canonical mode (ICANON), where
        // read(2) returns as soon as a line delimiter is read.
        if (result === 10) break;
      }
      if (bytesRead) {
        stream.node.atime = Date.now();
      }
      return bytesRead;
    },
    write(stream, buffer, offset, length, pos) {
      if (!stream.tty || !stream.tty.ops.put_char) {
        throw new FS.ErrnoError(ENXIO);
      }
      try {
        for (var i = 0; i < length; i++) {
          stream.tty.ops.put_char(stream.tty, buffer[offset + i]);
        }
      } catch (e) {
        throw new FS.ErrnoError(EIO);
      }
      if (length) {
        stream.node.mtime = stream.node.ctime = Date.now();
      }
      return i;
    }
  },
  default_tty_ops: {
    get_char(tty) {
      return FS_stdin_getChar();
    },
    put_char(tty, val) {
      if (val === null || val === 10) {
        out(UTF8ArrayToString(tty.output));
        tty.output = [];
      } else {
        if (val != 0) tty.output.push(val);
      }
    },
    fsync(tty) {
      if (tty.output?.length > 0) {
        out(UTF8ArrayToString(tty.output));
        tty.output = [];
      }
    },
    ioctl_tcgets(tty) {
      // typical setting
      return {
        c_iflag: ICRNL | IXON | IMAXBEL | IUTF8,
        c_oflag: OPOST | ONLCR,
        c_cflag: B38400 | CSIZE | CREAD,
        c_lflag: ISIG | ICANON | ECHO | ECHOE | ECHOK | ECHOCTL | ECHOKE | IEXTEN,
        c_cc: [ 3, 28, 127, 21, 4, 0, 1, 0, 17, 19, 26, 0, 18, 15, 23, 22, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 ]
      };
    },
    ioctl_tcsets(tty, optional_actions, data) {
      // currently just ignore
      return 0;
    },
    ioctl_tiocgwinsz(tty) {
      return [ 24, 80 ];
    }
  },
  default_tty1_ops: {
    put_char(tty, val) {
      if (val === null || val === 10) {
        err(UTF8ArrayToString(tty.output));
        tty.output = [];
      } else {
        if (val != 0) tty.output.push(val);
      }
    },
    fsync(tty) {
      if (tty.output?.length > 0) {
        err(UTF8ArrayToString(tty.output));
        tty.output = [];
      }
    }
  }
};

var initRandomFill = () => {
  // This block is not needed on v19+ since crypto.getRandomValues is builtin
  if (ENVIRONMENT_IS_NODE) {
    var nodeCrypto = require("node:crypto");
    return view => (nodeCrypto.randomFillSync(view), 0);
  }
  // like with most Web APIs, we can't use Web Crypto API directly on shared or resizable memory,
  // so we need to create an intermediate buffer and copy it to the destination
  return view => (view.set(crypto.getRandomValues(new Uint8Array(view.byteLength))), 
  0);
};

var randomFill = view => (randomFill = initRandomFill())(view);

var FS = {
  root: null,
  mounts: [],
  devices: {},
  streams: [],
  nextInode: 1,
  nameTable: [],
  currentPath: "/",
  initialized: false,
  ignorePermissions: true,
  syncFSRequests: 0,
  ErrnoError: class {
    name="ErrnoError";
    // We set the `name` property to be able to identify `FS.ErrnoError`
    // - the `name` is a standard ECMA-262 property of error objects. Kind of good to have it anyway.
    // - when using PROXYFS, an error can come from an underlying FS
    // as different FS objects have their own FS.ErrnoError each,
    // the test `err instanceof FS.ErrnoError` won't detect an error coming from another filesystem, causing bugs.
    // we'll use the reliable test `err.name == "ErrnoError"` instead
    constructor(errno) {
      this.errno = errno;
    }
  },
  FSStream: class {
    shared={};
    get object() {
      return this.node;
    }
    set object(val) {
      this.node = val;
    }
    get isRead() {
      return (this.flags & O_ACCMODE) !== O_WRONLY;
    }
    get isWrite() {
      return (this.flags & O_ACCMODE) !== O_RDONLY;
    }
    get isAppend() {
      return (this.flags & O_APPEND);
    }
    get flags() {
      return this.shared.flags;
    }
    set flags(val) {
      this.shared.flags = val;
    }
    get position() {
      return this.shared.position;
    }
    set position(val) {
      this.shared.position = val;
    }
  },
  FSNode: class {
    node_ops={};
    stream_ops={};
    readMode=S_IRUGO | S_IXUGO;
    writeMode=S_IWUGO;
    mounted=null;
    constructor(parent, name, mode, rdev) {
      if (!parent) {
        parent = this;
      }
      this.parent = parent;
      this.mount = parent.mount;
      this.id = FS.nextInode++;
      this.name = name;
      this.mode = mode;
      this.rdev = rdev;
      this.atime = this.mtime = this.ctime = Date.now();
    }
    get read() {
      return (this.mode & this.readMode) === this.readMode;
    }
    set read(val) {
      val ? this.mode |= this.readMode : this.mode &= ~this.readMode;
    }
    get write() {
      return (this.mode & this.writeMode) === this.writeMode;
    }
    set write(val) {
      val ? this.mode |= this.writeMode : this.mode &= ~this.writeMode;
    }
    get isFolder() {
      return FS.isDir(this.mode);
    }
    get isDevice() {
      return FS.isChrdev(this.mode);
    }
    // The per-inode readiness wait-queue. The node carries a Set of listener
    // entries {cb}; producers (SOCKFS, PIPEFS) call notifyListeners on a
    // readiness transition, and poll()/epoll consume it. It lives on the node
    // (not the fd) so dup'd fds share one queue. Only nodes that derive real
    // readiness (sockets, pipes, and an epoll's own node) ever use this -
    // always-ready types (regular files, ttys) never register or notify.
    addListener(cb, exclusive = false) {
      var entry = {
        cb,
        exclusive
      };
      var listeners = (this.listeners ??= new Set);
      listeners.add(entry);
      return {
        listeners,
        entry
      };
    }
    notifyListeners(flags) {
      // Iterates the set without copying, which is safe ONLY under a
      // load-bearing contract that every internal listener must honour:
      //   1. A listener must not run user code synchronously (a poll waiter only
      //      resolves a Promise; an epoll registration only re-lists +
      //      re-notifies; the epoll callback only schedules a tick). User code
      //      runs on a later tick, never inside this loop.
      //   2. A listener may delete entries only from ITS OWN waiter, never from
      //      a sibling node's set that may be mid-iteration. (Deleting an entry
      //      of the set being iterated here is fine - a Set tolerates removal of
      //      a not-yet-visited entry mid-iteration; mutating a *different* node's
      //      set is fine because that set is not being iterated.)
      // Violating either gives silently skipped wakeups that are near-impossible
      // to reproduce. Any new producer/listener must preserve it.
      if (!this.listeners) return;
      // Fire every non-exclusive listener. Among EPOLLEXCLUSIVE registrations
      // (one fd watched by several epolls) wake only one, rotating round-robin
      // per node, to avoid a thundering herd. (Only epoll registrations are ever
      // exclusive; poll waiters and a node's own consumers are not.)
      var excl;
      for (var entry of this.listeners) {
        if (entry.exclusive) (excl ||= []).push(entry); else entry.cb(flags);
      }
      if (excl) {
        var i = (this.exclTurn || 0) % excl.length;
        this.exclTurn = i + 1;
        excl[i].cb(flags);
      }
    }
  },
  lookupPath(path, opts = {}) {
    if (!path) {
      throw new FS.ErrnoError(ENOENT);
    }
    opts.follow_mount ??= true;
    if (!PATH.isAbs(path)) {
      path = FS.cwd() + "/" + path;
    }
    // limit max consecutive symlinks to SYMLOOP_MAX.
    linkloop: for (var nlinks = 0; nlinks < SYMLOOP_MAX; nlinks++) {
      // split the absolute path
      var parts = path.split("/").filter(p => !!p);
      // start at the root
      var current = FS.root;
      var current_path = "/";
      for (var i = 0; i < parts.length; i++) {
        var islast = (i === parts.length - 1);
        if (islast && opts.parent) {
          // stop resolving
          break;
        }
        if (parts[i] === ".") {
          continue;
        }
        if (parts[i] === "..") {
          current_path = PATH.dirname(current_path);
          if (FS.isRoot(current)) {
            path = current_path + "/" + parts.slice(i + 1).join("/");
            // We're making progress here, don't let many consecutive ..'s
            // lead to ELOOP
            nlinks--;
            continue linkloop;
          } else {
            current = current.parent;
          }
          continue;
        }
        current_path = PATH.join2(current_path, parts[i]);
        try {
          current = FS.lookupNode(current, parts[i]);
        } catch (e) {
          // if noent_okay is true, suppress a ENOENT in the last component
          // and return an object with an undefined node. This is needed for
          // resolving symlinks in the path when creating a file.
          if ((e?.errno === ENOENT) && islast && opts.noent_okay) {
            return {
              path: current_path
            };
          }
          throw e;
        }
        // jump to the mount's root node if this is a mountpoint
        if (FS.isMountpoint(current) && (!islast || opts.follow_mount)) {
          current = current.mounted.root;
        }
        // by default, lookupPath will not follow a symlink if it is the final path component.
        // setting opts.follow = true will override this behavior.
        if (FS.isLink(current.mode) && (!islast || opts.follow)) {
          if (!current.node_ops.readlink) {
            throw new FS.ErrnoError(ENOSYS);
          }
          var link = current.node_ops.readlink(current);
          if (!PATH.isAbs(link)) {
            link = PATH.dirname(current_path) + "/" + link;
          }
          path = link + "/" + parts.slice(i + 1).join("/");
          continue linkloop;
        }
      }
      return {
        path: current_path,
        node: current
      };
    }
    throw new FS.ErrnoError(ELOOP);
  },
  getPath(node) {
    var path;
    while (true) {
      if (FS.isRoot(node)) {
        var mount = node.mount.mountpoint;
        if (!path) return mount;
        return mount[mount.length - 1] !== "/" ? `${mount}/${path}` : mount + path;
      }
      path = path ? `${node.name}/${path}` : node.name;
      node = node.parent;
    }
  },
  hashName(parentid, name) {
    var hash = 0;
    for (var i = 0; i < name.length; i++) {
      hash = ((hash << 5) - hash + name.charCodeAt(i)) | 0;
    }
    return ((parentid + hash) >>> 0) % FS.nameTable.length;
  },
  hashAddNode(node) {
    var hash = FS.hashName(node.parent.id, node.name);
    node.name_next = FS.nameTable[hash];
    FS.nameTable[hash] = node;
  },
  hashRemoveNode(node) {
    var hash = FS.hashName(node.parent.id, node.name);
    if (FS.nameTable[hash] === node) {
      FS.nameTable[hash] = node.name_next;
    } else {
      var current = FS.nameTable[hash];
      while (current) {
        if (current.name_next === node) {
          current.name_next = node.name_next;
          break;
        }
        current = current.name_next;
      }
    }
  },
  lookupNode(parent, name) {
    var errCode = FS.mayLookup(parent);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    var hash = FS.hashName(parent.id, name);
    for (var node = FS.nameTable[hash]; node; node = node.name_next) {
      var nodeName = node.name;
      if (node.parent.id === parent.id && nodeName === name) {
        return node;
      }
    }
    // if we failed to find it in the cache, call into the VFS
    return FS.lookup(parent, name);
  },
  createNode(parent, name, mode, rdev = undefined) {
    var node = new FS.FSNode(parent, name, mode, rdev);
    FS.hashAddNode(node);
    return node;
  },
  destroyNode(node) {
    FS.hashRemoveNode(node);
  },
  isRoot(node) {
    return node === node.parent;
  },
  isMountpoint(node) {
    return !!node.mounted;
  },
  isFile(mode) {
    return (mode & S_IFMT) === S_IFREG;
  },
  isDir(mode) {
    return (mode & S_IFMT) === S_IFDIR;
  },
  isLink(mode) {
    return (mode & S_IFMT) === S_IFLNK;
  },
  isChrdev(mode) {
    return (mode & S_IFMT) === S_IFCHR;
  },
  isBlkdev(mode) {
    return (mode & S_IFMT) === S_IFBLK;
  },
  isFIFO(mode) {
    return (mode & S_IFMT) === S_IFIFO;
  },
  isSocket(mode) {
    return (mode & S_IFSOCK) === S_IFSOCK;
  },
  flagsToPermissionString(flag) {
    var perms = [ "r", "w", "rw" ][flag & 3];
    if ((flag & O_TRUNC)) {
      perms += "w";
    }
    return perms;
  },
  nodePermissions(node, perms) {
    if (FS.ignorePermissions) {
      return 0;
    }
    // return 0 if any user, group or owner bits are set.
    if (perms.includes("r") && !(node.mode & S_IRUGO)) {
      return EACCES;
    }
    if (perms.includes("w") && !(node.mode & S_IWUGO)) {
      return EACCES;
    }
    if (perms.includes("x") && !(node.mode & S_IXUGO)) {
      return EACCES;
    }
    return 0;
  },
  mayLookup(dir) {
    if (!FS.isDir(dir.mode)) return ENOTDIR;
    var errCode = FS.nodePermissions(dir, "x");
    if (errCode) return errCode;
    if (!dir.node_ops.lookup) return EACCES;
    return 0;
  },
  mayCreate(dir, name) {
    if (!FS.isDir(dir.mode)) {
      return ENOTDIR;
    }
    try {
      var node = FS.lookupNode(dir, name);
      return EEXIST;
    } catch (e) {}
    return FS.nodePermissions(dir, "wx");
  },
  mayDelete(dir, name, isdir) {
    var node;
    try {
      node = FS.lookupNode(dir, name);
    } catch (e) {
      return e.errno;
    }
    var errCode = FS.nodePermissions(dir, "wx");
    if (errCode) {
      return errCode;
    }
    if (isdir) {
      if (!FS.isDir(node.mode)) {
        return ENOTDIR;
      }
      if (FS.isRoot(node) || FS.getPath(node) === FS.cwd()) {
        return EBUSY;
      }
    } else if (FS.isDir(node.mode)) {
      return EISDIR;
    }
    return 0;
  },
  mayOpen(node, flags) {
    if (!node) {
      return ENOENT;
    }
    if (FS.isLink(node.mode)) {
      return ELOOP;
    }
    var mode = FS.flagsToPermissionString(flags);
    if (FS.isDir(node.mode)) {
      // opening for write
      // TODO: check for O_SEARCH? (== search for dir only)
      if (mode !== "r" || (flags & (O_TRUNC | O_CREAT))) {
        return EISDIR;
      }
    }
    return FS.nodePermissions(node, mode);
  },
  checkOpExists(op, err) {
    if (!op) {
      throw new FS.ErrnoError(err);
    }
    return op;
  },
  nextfd() {
    for (var fd = 0; fd <= FS_MAX_OPEN_FDS; fd++) {
      if (!FS.streams[fd]) {
        return fd;
      }
    }
    throw new FS.ErrnoError(EMFILE);
  },
  getStreamChecked(fd) {
    var stream = FS.getStream(fd);
    if (!stream) {
      throw new FS.ErrnoError(EBADF);
    }
    return stream;
  },
  getStream: fd => FS.streams[fd],
  createStream(stream, fd = -1) {
    // clone it, so we can return an instance of FSStream
    stream = Object.assign(new FS.FSStream, stream);
    if (fd == -1) {
      fd = FS.nextfd();
    }
    stream.fd = fd;
    FS.streams[fd] = stream;
    return stream;
  },
  closeStream(fd) {
    FS.streams[fd] = null;
  },
  dupStream(origStream, fd = -1) {
    var stream = FS.createStream(origStream, fd);
    stream.stream_ops?.dup?.(stream);
    return stream;
  },
  doSetAttr(stream, node, attr) {
    var setattr = stream?.stream_ops.setattr;
    var arg = setattr ? stream : node;
    setattr ??= node.node_ops.setattr;
    FS.checkOpExists(setattr, EPERM);
    try {
      setattr(arg, attr);
    } catch (e) {
      if (e instanceof RangeError) {
        throw new FS.ErrnoError(EFBIG);
      }
      throw e;
    }
  },
  chrdev_stream_ops: {
    open(stream) {
      var device = FS.getDevice(stream.node.rdev);
      // override node's stream ops with the device's
      stream.stream_ops = device.stream_ops;
      // forward the open call
      stream.stream_ops.open?.(stream);
    },
    llseek() {
      throw new FS.ErrnoError(ESPIPE);
    }
  },
  major: dev => ((dev) >> 8),
  minor: dev => ((dev) & 255),
  makedev: (ma, mi) => ((ma) << 8 | (mi)),
  registerDevice(dev, ops) {
    FS.devices[dev] = {
      stream_ops: ops
    };
  },
  getDevice: dev => FS.devices[dev],
  getMounts(mount) {
    var mounts = [];
    var check = [ mount ];
    while (check.length) {
      var m = check.pop();
      mounts.push(m);
      check.push(...m.mounts);
    }
    return mounts;
  },
  syncfs(populate, callback) {
    if (typeof populate === "function") {
      callback = populate;
      populate = false;
    }
    FS.syncFSRequests++;
    if (FS.syncFSRequests > 1) {
      err(`warning: ${FS.syncFSRequests} FS.syncfs operations in flight at once, probably just doing extra work`);
    }
    var mounts = FS.getMounts(FS.root.mount);
    var completed = 0;
    function doCallback(errCode) {
      FS.syncFSRequests--;
      return callback(errCode);
    }
    function done(errCode) {
      if (errCode) {
        if (!done.errored) {
          done.errored = true;
          return doCallback(errCode);
        }
        return;
      }
      if (++completed >= mounts.length) {
        doCallback(null);
      }
    }
    // sync all mounts
    for (var mount of mounts) {
      if (mount.type.syncfs) {
        mount.type.syncfs(mount, populate, done);
      } else {
        done(null);
      }
    }
  },
  mount(type, opts, mountpoint) {
    var root = mountpoint === "/";
    var pseudo = !mountpoint;
    var node;
    if (root && FS.root) {
      throw new FS.ErrnoError(EBUSY);
    } else if (!root && !pseudo) {
      var lookup = FS.lookupPath(mountpoint, {
        follow_mount: false
      });
      mountpoint = lookup.path;
      // use the absolute path
      node = lookup.node;
      if (FS.isMountpoint(node)) {
        throw new FS.ErrnoError(EBUSY);
      }
      if (!FS.isDir(node.mode)) {
        throw new FS.ErrnoError(ENOTDIR);
      }
    }
    var mount = {
      type,
      opts,
      mountpoint,
      mounts: []
    };
    // create a root node for the fs
    var mountRoot = type.mount(mount);
    mountRoot.mount = mount;
    mount.root = mountRoot;
    if (root) {
      FS.root = mountRoot;
    } else if (node) {
      // set as a mountpoint
      node.mounted = mount;
      // add the new mount to the current mount's children
      if (node.mount) {
        node.mount.mounts.push(mount);
      }
    }
    return mountRoot;
  },
  unmount(mountpoint) {
    var lookup = FS.lookupPath(mountpoint, {
      follow_mount: false
    });
    if (!FS.isMountpoint(lookup.node)) {
      throw new FS.ErrnoError(EINVAL);
    }
    // destroy the nodes for this mount, and all its child mounts
    var node = lookup.node;
    var mount = node.mounted;
    var mounts = FS.getMounts(mount);
    for (var [hash, current] of Object.entries(FS.nameTable)) {
      while (current) {
        var next = current.name_next;
        if (mounts.includes(current.mount)) {
          FS.destroyNode(current);
        }
        current = next;
      }
    }
    // no longer a mountpoint
    node.mounted = null;
    // remove this mount from the child mounts
    var idx = node.mount.mounts.indexOf(mount);
    node.mount.mounts.splice(idx, 1);
  },
  lookup(parent, name) {
    return parent.node_ops.lookup(parent, name);
  },
  mknod(path, mode, dev) {
    var lookup = FS.lookupPath(path, {
      parent: true
    });
    var parent = lookup.node;
    var name = PATH.basename(path);
    if (!name) {
      throw new FS.ErrnoError(EINVAL);
    }
    if (name === "." || name === "..") {
      throw new FS.ErrnoError(EEXIST);
    }
    var errCode = FS.mayCreate(parent, name);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    if (!parent.node_ops.mknod) {
      throw new FS.ErrnoError(EPERM);
    }
    return parent.node_ops.mknod(parent, name, mode, dev);
  },
  statfs(path) {
    return FS.statfsNode(FS.lookupPath(path, {
      follow: true
    }).node);
  },
  statfsStream(stream) {
    // We keep a separate statfsStream function because noderawfs overrides
    // it. In noderawfs, stream.node is sometimes null. Instead, we need to
    // look at stream.path.
    return FS.statfsNode(stream.node);
  },
  statfsNode(node) {
    // NOTE: None of the defaults here are true. We're just returning safe and
    //       sane values. Currently nodefs and rawfs replace these defaults,
    //       other file systems leave them alone.
    var rtn = {
      bsize: 4096,
      frsize: 4096,
      blocks: 1e6,
      bfree: 5e5,
      bavail: 5e5,
      files: FS.nextInode,
      ffree: FS.nextInode - 1,
      fsid: 42,
      flags: 2,
      namelen: NAME_MAX
    };
    if (node.node_ops.statfs) {
      Object.assign(rtn, node.node_ops.statfs(node.mount.opts.root));
    }
    return rtn;
  },
  create(path, mode = S_IRUGO | S_IWUGO) {
    mode &= S_IALLUGO;
    mode |= S_IFREG;
    return FS.mknod(path, mode, 0);
  },
  mkdir(path, mode = S_IRWXUGO) {
    mode &= S_IRWXUGO | S_ISVTX;
    mode |= S_IFDIR;
    return FS.mknod(path, mode, 0);
  },
  mkdirTree(path, mode = S_IRWXUGO) {
    var dirs = path.split("/");
    var d = "";
    for (var dir of dirs) {
      if (!dir) continue;
      if (d || PATH.isAbs(path)) d += "/";
      d += dir;
      try {
        FS.mkdir(d, mode);
      } catch (e) {
        if (e.errno != EEXIST) throw e;
      }
    }
  },
  mkdev(path, mode, dev = undefined) {
    if (typeof dev === "undefined") {
      dev = mode;
      mode = S_IRUGO | S_IWUGO;
    }
    mode |= S_IFCHR;
    return FS.mknod(path, mode, dev);
  },
  symlink(oldpath, newpath) {
    if (!PATH_FS.resolve(oldpath)) {
      throw new FS.ErrnoError(ENOENT);
    }
    var lookup = FS.lookupPath(newpath, {
      parent: true
    });
    var parent = lookup.node;
    if (!parent) {
      throw new FS.ErrnoError(ENOENT);
    }
    var newname = PATH.basename(newpath);
    var errCode = FS.mayCreate(parent, newname);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    if (!parent.node_ops.symlink) {
      throw new FS.ErrnoError(EPERM);
    }
    return parent.node_ops.symlink(parent, newname, oldpath);
  },
  link(oldpath, newpath, flags) {
    var lookup = FS.lookupPath(newpath, {
      parent: true
    });
    var parent = lookup.node;
    if (!parent) {
      throw new FS.ErrnoError(ENOENT);
    }
    var newname = PATH.basename(newpath);
    var errCode = FS.mayCreate(parent, newname);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    // Hardlinks are only supported by filesystem backends that provide a
    // `link` node op (e.g. NODERAWFS backed by the host). NODEFS omits it:
    // a host hardlink cannot be confined to the mount root.
    if (!parent.node_ops.link) {
      throw new FS.ErrnoError(EMLINK);
    }
    return parent.node_ops.link(parent, newname, oldpath, flags);
  },
  rename(old_path, new_path) {
    var old_dirname = PATH.dirname(old_path);
    var new_dirname = PATH.dirname(new_path);
    var old_name = PATH.basename(old_path);
    var new_name = PATH.basename(new_path);
    // parents must exist
    var lookup, old_dir, new_dir;
    // let the errors from non existent directories percolate up
    lookup = FS.lookupPath(old_path, {
      parent: true
    });
    old_dir = lookup.node;
    lookup = FS.lookupPath(new_path, {
      parent: true
    });
    new_dir = lookup.node;
    if (!old_dir || !new_dir) throw new FS.ErrnoError(ENOENT);
    // need to be part of the same mount
    if (old_dir.mount !== new_dir.mount) {
      throw new FS.ErrnoError(EXDEV);
    }
    // source must exist
    var old_node = FS.lookupNode(old_dir, old_name);
    // old path should not be an ancestor of the new path
    var relative = PATH_FS.relative(old_path, new_dirname);
    if (relative.charAt(0) !== ".") {
      throw new FS.ErrnoError(EINVAL);
    }
    // new path should not be an ancestor of the old path
    relative = PATH_FS.relative(new_path, old_dirname);
    if (relative.charAt(0) !== ".") {
      throw new FS.ErrnoError(ENOTEMPTY);
    }
    // see if the new path already exists
    var new_node;
    try {
      new_node = FS.lookupNode(new_dir, new_name);
    } catch (e) {}
    // early out if nothing needs to change
    if (old_node === new_node) {
      return;
    }
    // we'll need to delete the old entry
    var isdir = FS.isDir(old_node.mode);
    var errCode = FS.mayDelete(old_dir, old_name, isdir);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    // need delete permissions if we'll be overwriting.
    // need create permissions if new doesn't already exist.
    errCode = new_node ? FS.mayDelete(new_dir, new_name, isdir) : FS.mayCreate(new_dir, new_name);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    if (!old_dir.node_ops.rename) {
      throw new FS.ErrnoError(EPERM);
    }
    if (FS.isMountpoint(old_node) || (new_node && FS.isMountpoint(new_node))) {
      throw new FS.ErrnoError(EBUSY);
    }
    // if we are going to change the parent, check write permissions
    if (new_dir !== old_dir) {
      errCode = FS.nodePermissions(old_dir, "w");
      if (errCode) {
        throw new FS.ErrnoError(errCode);
      }
    }
    // remove the node from the lookup hash
    FS.hashRemoveNode(old_node);
    // do the underlying fs rename
    try {
      old_dir.node_ops.rename(old_node, new_dir, new_name);
      // The replaced node is stale now. Evict it only after the rename
      // succeeded: backends like NODEFS report node.id as st_ino.
      if (new_node) {
        FS.hashRemoveNode(new_node);
      }
      // update old node (we do this here to avoid each backend
      // needing to)
      old_node.parent = new_dir;
    } catch (e) {
      throw e;
    } finally {
      // add the node back to the hash (in case node_ops.rename
      // changed its name)
      FS.hashAddNode(old_node);
    }
  },
  rmdir(path) {
    var lookup = FS.lookupPath(path, {
      parent: true
    });
    var parent = lookup.node;
    var name = PATH.basename(path);
    var node = FS.lookupNode(parent, name);
    var errCode = FS.mayDelete(parent, name, true);
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    if (!parent.node_ops.rmdir) {
      throw new FS.ErrnoError(EPERM);
    }
    if (FS.isMountpoint(node)) {
      throw new FS.ErrnoError(EBUSY);
    }
    parent.node_ops.rmdir(parent, name);
    FS.destroyNode(node);
  },
  readdir(path) {
    var lookup = FS.lookupPath(path, {
      follow: true
    });
    var node = lookup.node;
    var readdir = FS.checkOpExists(node.node_ops.readdir, ENOTDIR);
    return readdir(node);
  },
  unlink(path) {
    var lookup = FS.lookupPath(path, {
      parent: true
    });
    var parent = lookup.node;
    if (!parent) {
      throw new FS.ErrnoError(ENOENT);
    }
    var name = PATH.basename(path);
    var node = FS.lookupNode(parent, name);
    var errCode = FS.mayDelete(parent, name, false);
    if (errCode) {
      // According to POSIX, we should map EISDIR to EPERM, but
      // we instead do what Linux does (and we must, as we use
      // the musl linux libc).
      throw new FS.ErrnoError(errCode);
    }
    if (!parent.node_ops.unlink) {
      throw new FS.ErrnoError(EPERM);
    }
    if (FS.isMountpoint(node)) {
      throw new FS.ErrnoError(EBUSY);
    }
    parent.node_ops.unlink(parent, name);
    FS.destroyNode(node);
  },
  readlink(path) {
    var lookup = FS.lookupPath(path);
    var link = lookup.node;
    if (!link) {
      throw new FS.ErrnoError(ENOENT);
    }
    if (!link.node_ops.readlink) {
      throw new FS.ErrnoError(EINVAL);
    }
    return link.node_ops.readlink(link);
  },
  stat(path, dontFollow = false) {
    var lookup = FS.lookupPath(path, {
      follow: !dontFollow
    });
    var node = lookup.node;
    var getattr = FS.checkOpExists(node.node_ops.getattr, EPERM);
    return getattr(node);
  },
  fstat(fd) {
    var stream = FS.getStreamChecked(fd);
    var node = stream.node;
    var getattr = stream.stream_ops.getattr;
    var arg = getattr ? stream : node;
    getattr ??= node.node_ops.getattr;
    FS.checkOpExists(getattr, EPERM);
    return getattr(arg);
  },
  lstat(path) {
    return FS.stat(path, true);
  },
  doChmod(stream, node, mode, dontFollow = false) {
    FS.doSetAttr(stream, node, {
      mode: (mode & S_IALLUGO) | (node.mode & ~S_IALLUGO),
      ctime: Date.now(),
      dontFollow
    });
  },
  chmod(path, mode, dontFollow = false) {
    var node;
    if (typeof path === "string") {
      var lookup = FS.lookupPath(path, {
        follow: !dontFollow
      });
      node = lookup.node;
    } else {
      node = path;
    }
    FS.doChmod(null, node, mode, dontFollow);
  },
  lchmod(path, mode) {
    FS.chmod(path, mode, true);
  },
  fchmod(fd, mode) {
    var stream = FS.getStreamChecked(fd);
    FS.doChmod(stream, stream.node, mode, false);
  },
  doChown(stream, node, dontFollow = false) {
    FS.doSetAttr(stream, node, {
      timestamp: Date.now(),
      dontFollow
    });
  },
  chown(path, uid, gid, dontFollow = false) {
    var node;
    if (typeof path === "string") {
      var lookup = FS.lookupPath(path, {
        follow: !dontFollow
      });
      node = lookup.node;
    } else {
      node = path;
    }
    FS.doChown(null, node, dontFollow);
  },
  lchown(path, uid, gid) {
    FS.chown(path, uid, gid, true);
  },
  fchown(fd, uid, gid) {
    var stream = FS.getStreamChecked(fd);
    FS.doChown(stream, stream.node, false);
  },
  doTruncate(stream, node, len) {
    if (FS.isDir(node.mode)) {
      throw new FS.ErrnoError(EISDIR);
    }
    if (!FS.isFile(node.mode)) {
      throw new FS.ErrnoError(EINVAL);
    }
    var errCode = FS.nodePermissions(node, "w");
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    FS.doSetAttr(stream, node, {
      size: len,
      timestamp: Date.now()
    });
  },
  truncate(path, len) {
    if (len < 0) {
      throw new FS.ErrnoError(EINVAL);
    }
    var node;
    if (typeof path === "string") {
      var lookup = FS.lookupPath(path, {
        follow: true
      });
      node = lookup.node;
    } else {
      node = path;
    }
    FS.doTruncate(null, node, len);
  },
  ftruncate(fd, len) {
    var stream = FS.getStreamChecked(fd);
    if (len < 0 || (stream.flags & O_ACCMODE) === O_RDONLY) {
      throw new FS.ErrnoError(EINVAL);
    }
    FS.doTruncate(stream, stream.node, len);
  },
  utime(path, atime, mtime, dontFollow = false) {
    var lookup = FS.lookupPath(path, {
      follow: !dontFollow
    });
    FS.doSetAttr(null, lookup.node, {
      atime,
      mtime,
      dontFollow
    });
  },
  open(path, flags, mode = S_IRUGO | S_IWUGO) {
    if (path === "") {
      throw new FS.ErrnoError(ENOENT);
    }
    flags = FS_modeStringToFlags(flags);
    if ((flags & O_CREAT)) {
      mode = (mode & S_IALLUGO) | S_IFREG;
    } else {
      mode = 0;
    }
    var node;
    var isDirPath;
    if (typeof path === "object") {
      node = path;
    } else {
      isDirPath = path.endsWith("/");
      // noent_okay makes it so that if the final component of the path
      // doesn't exist, lookupPath returns `node: undefined`. `path` will be
      // updated to point to the target of all symlinks.
      ({node, path} = FS.lookupPath(path, {
        follow: !(flags & O_NOFOLLOW),
        noent_okay: true
      }));
    }
    // perhaps we need to create the node
    var created = false;
    if ((flags & O_CREAT)) {
      if (node) {
        // if O_CREAT and O_EXCL are set, error out if the node already exists
        if ((flags & O_EXCL)) {
          throw new FS.ErrnoError(EEXIST);
        }
      } else if (isDirPath) {
        throw new FS.ErrnoError(EISDIR);
      } else {
        // node doesn't exist, try to create it
        // Ignore the permission bits here to ensure we can `open` this new
        // file below. We use chmod below to apply the permissions once the
        // file is open.
        node = FS.mknod(path, mode | S_IRWXUGO, 0);
        created = true;
      }
    }
    if (!node) {
      throw new FS.ErrnoError(ENOENT);
    }
    // can't truncate a device
    if (FS.isChrdev(node.mode)) {
      flags &= ~O_TRUNC;
    }
    // if asked only for a directory, then this must be one
    if ((flags & O_DIRECTORY) && !FS.isDir(node.mode)) {
      throw new FS.ErrnoError(ENOTDIR);
    }
    // check permissions, if this is not a file we just created now (it is ok to
    // create and write to a file with read-only permissions; it is read-only
    // for later use)
    if (!created) {
      var errCode = FS.mayOpen(node, flags);
      if (errCode) {
        throw new FS.ErrnoError(errCode);
      }
    }
    // do truncation if necessary
    if ((flags & O_TRUNC) && !created) {
      FS.truncate(node, 0);
    }
    // we've already handled these, don't pass down to the underlying vfs
    flags &= ~(O_EXCL | O_TRUNC | O_NOFOLLOW);
    // register the stream with the filesystem
    var stream = FS.createStream({
      node,
      path: FS.getPath(node),
      // we want the absolute path to the node
      flags,
      seekable: true,
      position: 0,
      stream_ops: node.stream_ops,
      // used by the file family libc calls (fopen, fwrite, ferror, etc.)
      ungotten: [],
      error: false
    });
    // call the new stream's open function
    if (stream.stream_ops.open) {
      stream.stream_ops.open(stream);
    }
    if (created) {
      FS.chmod(node, mode & S_IRWXUGO);
    }
    return stream;
  },
  close(stream) {
    if (FS.isClosed(stream)) {
      throw new FS.ErrnoError(EBADF);
    }
    if (stream.getdents) stream.getdents = null;
    // free readdir state
    // The fd is going away: wake anything waiting on it (poll/epoll) with
    // POLLNVAL so a blocking wait unblocks and an epoll registration is evicted
    // on its next derive. Only sockets/pipes/epoll ever carry a wait-queue, so
    // for every other stream (incl. nodeless noderawfs stdio) this is a no-op.
    stream.node?.notifyListeners(POLLNVAL);
    try {
      if (stream.stream_ops.close) {
        stream.stream_ops.close(stream);
      }
    } catch (e) {
      throw e;
    } finally {
      FS.closeStream(stream.fd);
    }
    stream.fd = null;
  },
  isClosed(stream) {
    return stream.fd === null;
  },
  llseek(stream, offset, whence) {
    if (FS.isClosed(stream)) {
      throw new FS.ErrnoError(EBADF);
    }
    if (!stream.seekable || !stream.stream_ops.llseek) {
      throw new FS.ErrnoError(ESPIPE);
    }
    if (whence != SEEK_SET && whence != SEEK_CUR && whence != SEEK_END) {
      throw new FS.ErrnoError(EINVAL);
    }
    stream.position = stream.stream_ops.llseek(stream, offset, whence);
    stream.ungotten = [];
    return stream.position;
  },
  read(stream, buffer, offset, length, position = undefined) {
    if (length < 0 || position < 0) {
      throw new FS.ErrnoError(EINVAL);
    }
    if (FS.isClosed(stream)) {
      throw new FS.ErrnoError(EBADF);
    }
    if ((stream.flags & O_ACCMODE) === O_WRONLY) {
      throw new FS.ErrnoError(EBADF);
    }
    if (FS.isDir(stream.node.mode)) {
      throw new FS.ErrnoError(EISDIR);
    }
    if (!stream.stream_ops.read) {
      throw new FS.ErrnoError(EINVAL);
    }
    var seeking = typeof position !== "undefined";
    if (!seeking) {
      position = stream.position;
    } else if (!stream.seekable) {
      throw new FS.ErrnoError(ESPIPE);
    }
    var bytesRead = stream.stream_ops.read(stream, buffer, offset, length, position);
    if (!seeking) stream.position += bytesRead;
    return bytesRead;
  },
  write(stream, buffer, offset, length, position = undefined, canOwn = undefined) {
    if (length < 0 || position < 0) {
      throw new FS.ErrnoError(EINVAL);
    }
    if (FS.isClosed(stream)) {
      throw new FS.ErrnoError(EBADF);
    }
    if ((stream.flags & O_ACCMODE) === O_RDONLY) {
      throw new FS.ErrnoError(EBADF);
    }
    if (FS.isDir(stream.node.mode)) {
      throw new FS.ErrnoError(EISDIR);
    }
    if (!stream.stream_ops.write) {
      throw new FS.ErrnoError(EINVAL);
    }
    if (stream.seekable && stream.flags & O_APPEND) {
      // seek to the end before writing in append mode
      FS.llseek(stream, 0, SEEK_END);
    }
    var seeking = typeof position !== "undefined";
    if (!seeking) {
      position = stream.position;
    } else if (!stream.seekable) {
      throw new FS.ErrnoError(ESPIPE);
    }
    var bytesWritten = stream.stream_ops.write(stream, buffer, offset, length, position, canOwn);
    if (!seeking) stream.position += bytesWritten;
    return bytesWritten;
  },
  mmap(stream, length, position, prot, flags) {
    // User requests writing to file (prot & PROT_WRITE != 0).
    // Checking if we have permissions to write to the file unless
    // MAP_PRIVATE flag is set. According to POSIX spec it is possible
    // to write to file opened in read-only mode with MAP_PRIVATE flag,
    // as all modifications will be visible only in the memory of
    // the current process.
    if ((prot & PROT_WRITE) && !(flags & MAP_PRIVATE) && (stream.flags & O_ACCMODE) !== O_RDWR) {
      throw new FS.ErrnoError(EACCES);
    }
    if ((stream.flags & O_ACCMODE) === O_WRONLY) {
      throw new FS.ErrnoError(EACCES);
    }
    if (!stream.stream_ops.mmap) {
      throw new FS.ErrnoError(ENODEV);
    }
    if (!length) {
      throw new FS.ErrnoError(EINVAL);
    }
    return stream.stream_ops.mmap(stream, length, position, prot, flags);
  },
  msync(stream, buffer, offset, length, mmapFlags) {
    if (!stream.stream_ops.msync) {
      return 0;
    }
    return stream.stream_ops.msync(stream, buffer, offset, length, mmapFlags);
  },
  ioctl(stream, cmd, arg) {
    if (!stream.stream_ops.ioctl) {
      throw new FS.ErrnoError(ENOTTY);
    }
    return stream.stream_ops.ioctl(stream, cmd, arg);
  },
  readFile(path, opts = {}) {
    opts.flags ??= O_RDONLY;
    opts.encoding ??= "binary";
    if (opts.encoding !== "utf8" && opts.encoding !== "binary") {
      abort(`Invalid encoding type "${opts.encoding}"`);
    }
    var stream = FS.open(path, opts.flags);
    var stat = FS.stat(path);
    var length = stat.size;
    var buf = new Uint8Array(length);
    FS.read(stream, buf, 0, length, 0);
    if (opts.encoding === "utf8") {
      buf = UTF8ArrayToString(buf);
    }
    FS.close(stream);
    return buf;
  },
  writeFile(path, data, opts = {}) {
    opts.flags ??= O_TRUNC | O_CREAT | O_WRONLY;
    var stream = FS.open(path, opts.flags, opts.mode);
    data = FS_fileDataToTypedArray(data);
    FS.write(stream, data, 0, data.byteLength, undefined, opts.canOwn);
    FS.close(stream);
  },
  cwd: () => FS.currentPath,
  chdir(path) {
    var lookup = FS.lookupPath(path, {
      follow: true
    });
    if (lookup.node === null) {
      throw new FS.ErrnoError(ENOENT);
    }
    if (!FS.isDir(lookup.node.mode)) {
      throw new FS.ErrnoError(ENOTDIR);
    }
    var errCode = FS.nodePermissions(lookup.node, "x");
    if (errCode) {
      throw new FS.ErrnoError(errCode);
    }
    FS.currentPath = lookup.path;
  },
  createDefaultDirectories() {
    FS.mkdir("/tmp");
    FS.mkdir("/home");
    FS.mkdir("/home/web_user");
  },
  createDefaultDevices() {
    // create /dev
    FS.mkdir("/dev");
    // setup /dev/null
    FS.registerDevice(FS.makedev(1, 3), {
      read: () => 0,
      write: (stream, buffer, offset, length, pos) => length,
      llseek: () => 0
    });
    FS.mkdev("/dev/null", FS.makedev(1, 3));
    // setup /dev/tty and /dev/tty1
    // stderr needs to print output using err() rather than out()
    // so we register a second tty just for it.
    TTY.register(FS.makedev(5, 0), TTY.default_tty_ops);
    TTY.register(FS.makedev(6, 0), TTY.default_tty1_ops);
    FS.mkdev("/dev/tty", FS.makedev(5, 0));
    FS.mkdev("/dev/tty1", FS.makedev(6, 0));
    // setup /dev/[u]random
    // use a buffer to avoid overhead of individual crypto calls per byte
    var randomBuffer = new Uint8Array(1024), randomLeft = 0;
    var randomByte = () => {
      if (!randomLeft) {
        randomFill(randomBuffer);
        randomLeft = randomBuffer.byteLength;
      }
      return randomBuffer[--randomLeft];
    };
    FS.createDevice("/dev", "random", randomByte);
    FS.createDevice("/dev", "urandom", randomByte);
    // we're not going to emulate the actual shm device,
    // just create the tmp dirs that reside in it commonly
    FS.mkdir("/dev/shm");
    FS.mkdir("/dev/shm/tmp");
  },
  createSpecialDirectories() {
    // create /proc/self/fd which allows /proc/self/fd/6 => readlink gives the
    // name of the stream for fd 6 (see test_unistd_ttyname)
    FS.mkdir("/proc");
    var proc_self = FS.mkdir("/proc/self");
    FS.mkdir("/proc/self/fd");
    FS.mount({
      mount() {
        var node = FS.createNode(proc_self, "fd", S_IFDIR | S_IRWXUGO, S_IXUGO);
        node.stream_ops = {
          llseek: MEMFS.stream_ops.llseek
        };
        node.node_ops = {
          lookup(parent, name) {
            var fd = +name;
            var stream = FS.getStreamChecked(fd);
            var ret = {
              parent: null,
              mount: {
                mountpoint: "fake"
              },
              node_ops: {
                readlink: () => stream.path
              },
              id: fd + 1
            };
            ret.parent = ret;
            // make it look like a simple root node
            return ret;
          },
          readdir() {
            return Array.from(FS.streams.entries()).filter(([k, v]) => v).map(([k, v]) => k.toString());
          }
        };
        return node;
      }
    }, {}, "/proc/self/fd");
  },
  createStandardStreams(input, output, error) {
    // TODO deprecate the old functionality of a single
    // input / output callback and that utilizes FS.createDevice
    // and instead require a unique set of stream ops
    // by default, we symlink the standard streams to the
    // default tty devices. however, if the standard streams
    // have been overwritten we create a unique device for
    // them instead.
    if (input) {
      FS.createDevice("/dev", "stdin", input);
    } else {
      FS.symlink("/dev/tty", "/dev/stdin");
    }
    if (output) {
      FS.createDevice("/dev", "stdout", null, output);
    } else {
      FS.symlink("/dev/tty", "/dev/stdout");
    }
    if (error) {
      FS.createDevice("/dev", "stderr", null, error);
    } else {
      FS.symlink("/dev/tty1", "/dev/stderr");
    }
    // open default streams for the stdin, stdout and stderr devices
    var stdin = FS.open("/dev/stdin", O_RDONLY);
    var stdout = FS.open("/dev/stdout", O_WRONLY);
    var stderr = FS.open("/dev/stderr", O_WRONLY);
  },
  staticInit() {
    FS.nameTable.length = 4096;
    FS.mount(MEMFS, {}, "/");
    FS.createDefaultDirectories();
    FS.createDefaultDevices();
    FS.createSpecialDirectories();
  },
  init(input = undefined, output = undefined, error = undefined) {
    FS.initialized = true;
    // Allow Module.stdin etc. to provide defaults, if none explicitly passed to us here
    input ??= Module["stdin"];
    output ??= Module["stdout"];
    error ??= Module["stderr"];
    FS.createStandardStreams(input, output, error);
  },
  quit() {
    FS.initialized = false;
    // force-flush all streams, so we get musl std streams printed out
    // close all of our streams
    for (var stream of FS.streams) {
      if (stream) {
        FS.close(stream);
      }
    }
  },
  analyzePath(path, dontResolveLastLink = false) {
    // operate from within the context of the symlink's target
    try {
      var lookup = FS.lookupPath(path, {
        follow: !dontResolveLastLink
      });
      path = lookup.path;
    } catch (e) {}
    var ret = {
      isRoot: false,
      exists: false,
      error: 0,
      name: null,
      path: null,
      object: null,
      parentExists: false,
      parentPath: null,
      parentObject: null
    };
    try {
      var lookup = FS.lookupPath(path, {
        parent: true
      });
      ret.parentExists = true;
      ret.parentPath = lookup.path;
      ret.parentObject = lookup.node;
      ret.name = PATH.basename(path);
      lookup = FS.lookupPath(path, {
        follow: !dontResolveLastLink
      });
      ret.exists = true;
      ret.path = lookup.path;
      ret.object = lookup.node;
      ret.name = lookup.node.name;
      ret.isRoot = lookup.path === "/";
    } catch (e) {
      ret.error = e.errno;
    }
    return ret;
  },
  createPath(parent, path, canRead = undefined, canWrite = undefined) {
    parent = typeof parent === "string" ? parent : FS.getPath(parent);
    var parts = path.split("/").reverse();
    while (parts.length) {
      var part = parts.pop();
      if (!part) continue;
      var current = PATH.join2(parent, part);
      try {
        FS.mkdir(current);
      } catch (e) {
        if (e.errno != EEXIST) throw e;
      }
      parent = current;
    }
    return current;
  },
  createFile(parent, name, properties, canRead = undefined, canWrite = undefined) {
    var path = PATH.join2(typeof parent === "string" ? parent : FS.getPath(parent), name);
    var mode = FS_getMode(canRead, canWrite);
    return FS.create(path, mode);
  },
  createDataFile(parent, name, data = undefined, canRead = undefined, canWrite = undefined, canOwn = undefined) {
    var path = name;
    if (parent) {
      parent = typeof parent === "string" ? parent : FS.getPath(parent);
      path = name ? PATH.join2(parent, name) : parent;
    }
    var mode = FS_getMode(canRead, canWrite);
    var node = FS.create(path, mode);
    if (data) {
      data = FS_fileDataToTypedArray(data);
      // make sure we can write to the file
      FS.chmod(node, mode | S_IWUGO);
      var stream = FS.open(node, O_TRUNC | O_CREAT | O_WRONLY);
      FS.write(stream, data, 0, data.length, 0, canOwn);
      FS.close(stream);
      FS.chmod(node, mode);
    }
  },
  createDevice(parent, name, input = undefined, output = undefined) {
    var path = PATH.join2(typeof parent === "string" ? parent : FS.getPath(parent), name);
    var mode = FS_getMode(!!input, !!output);
    FS.createDevice.major ??= 64;
    var dev = FS.makedev(FS.createDevice.major++, 0);
    // Create a fake device that a set of stream ops to emulate
    // the old behavior.
    FS.registerDevice(dev, {
      open(stream) {
        stream.seekable = false;
      },
      close(stream) {
        // flush any pending line data
        if (output?.buffer?.length) {
          output(10);
        }
      },
      read(stream, buffer, offset, length, pos) {
        var bytesRead = 0;
        for (var i = 0; i < length; i++) {
          var result;
          try {
            result = input();
          } catch (e) {
            throw new FS.ErrnoError(EIO);
          }
          if (result === undefined && !bytesRead) {
            throw new FS.ErrnoError(EAGAIN);
          }
          if (result === null || result === undefined) break;
          bytesRead++;
          buffer[offset + i] = result;
        }
        if (bytesRead) {
          stream.node.atime = Date.now();
        }
        return bytesRead;
      },
      write(stream, buffer, offset, length, pos) {
        for (var i = 0; i < length; i++) {
          try {
            output(buffer[offset + i]);
          } catch (e) {
            throw new FS.ErrnoError(EIO);
          }
        }
        if (length) {
          stream.node.mtime = stream.node.ctime = Date.now();
        }
        return i;
      }
    });
    return FS.mkdev(path, mode, dev);
  },
  forceLoadFile(obj) {
    if (obj.isDevice || obj.isFolder || obj.link || obj.contents) return true;
    if (globalThis.XMLHttpRequest) {
      abort("Lazy loading should have been performed (contents set) in createLazyFile, but it was not. Lazy loading only works in web workers. Use --embed-file or --preload-file in emcc on the main thread.");
    } else {
      // Command-line.
      try {
        obj.contents = readBinary(obj.url);
      } catch (e) {
        throw new FS.ErrnoError(EIO);
      }
    }
  },
  createLazyFile(parent, name, url, canRead = undefined, canWrite = undefined) {
    // Lazy chunked Uint8Array (implements get and length from Uint8Array).
    // Actual getting is abstracted away for eventual reuse.
    class LazyUint8Array {
      lengthKnown=false;
      chunks=[];
      // Loaded chunks. Index is the chunk number
      get(idx) {
        if (idx > this.length - 1 || idx < 0) {
          return undefined;
        }
        var chunkOffset = idx % this.chunkSize;
        var chunkNum = (idx / this.chunkSize) | 0;
        return this.getter(chunkNum)[chunkOffset];
      }
      setDataGetter(getter) {
        this.getter = getter;
      }
      cacheLength() {
        // Find length
        var xhr = new XMLHttpRequest;
        xhr.open("HEAD", url, false);
        xhr.send(null);
        if (!(xhr.status >= 200 && xhr.status < 300 || xhr.status === 304)) abort(`Couldn't load ${url}. Status: ${xhr.status}`);
        var datalength = Number(xhr.getResponseHeader("Content-length"));
        var header;
        var hasByteServing = (header = xhr.getResponseHeader("Accept-Ranges")) && header === "bytes";
        var usesGzip = (header = xhr.getResponseHeader("Content-Encoding")) && header === "gzip";
        var chunkSize = 1024 * 1024;
        // Chunk size in bytes
        if (!hasByteServing) chunkSize = datalength;
        // Function to get a range from the remote URL.
        var doXHR = (from, to) => {
          if (from > to) abort(`invalid range (${from}, ${to}) or no bytes requested!`);
          if (to > datalength - 1) abort(`only ${datalength} bytes available! programmer error!`);
          // TODO: Use mozResponseArrayBuffer, responseStream, etc. if available.
          var xhr = new XMLHttpRequest;
          xhr.open("GET", url, false);
          if (datalength !== chunkSize) xhr.setRequestHeader("Range", `bytes=${from}-${to}`);
          // Some hints to the browser that we want binary data.
          xhr.responseType = "arraybuffer";
          if (xhr.overrideMimeType) {
            xhr.overrideMimeType("text/plain; charset=x-user-defined");
          }
          xhr.send(null);
          if (!(xhr.status >= 200 && xhr.status < 300 || xhr.status === 304)) abort(`Couldn't load ${url}. Status: ${xhr.status}`);
          if (xhr.response !== undefined) {
            return new Uint8Array(/** @type{Array<number>} */ (xhr.response || []));
          }
          return intArrayFromString(xhr.responseText ?? "", true);
        };
        var lazyArray = this;
        lazyArray.setDataGetter(chunkNum => {
          var start = chunkNum * chunkSize;
          var end = (chunkNum + 1) * chunkSize - 1;
          // including this byte
          end = Math.min(end, datalength - 1);
          // if datalength-1 is selected, this is the last block
          if (typeof lazyArray.chunks[chunkNum] === "undefined") {
            lazyArray.chunks[chunkNum] = doXHR(start, end);
          }
          if (typeof lazyArray.chunks[chunkNum] === "undefined") abort("doXHR failed!");
          return lazyArray.chunks[chunkNum];
        });
        if (usesGzip || !datalength) {
          // if the server uses gzip or doesn't supply the length, we have to download the whole file to get the (uncompressed) length
          chunkSize = datalength = 1;
          // this will force getter(0)/doXHR do download the whole file
          datalength = this.getter(0).length;
          chunkSize = datalength;
          out("LazyFiles on gzip forces download of the whole file when length is accessed");
        }
        this._length = datalength;
        this._chunkSize = chunkSize;
        this.lengthKnown = true;
      }
      get length() {
        if (!this.lengthKnown) {
          this.cacheLength();
        }
        return this._length;
      }
      get chunkSize() {
        if (!this.lengthKnown) {
          this.cacheLength();
        }
        return this._chunkSize;
      }
    }
    if (globalThis.XMLHttpRequest) {
      if (!ENVIRONMENT_IS_WORKER) abort("Cannot do synchronous binary XHRs outside webworkers in modern browsers. Use --embed-file or --preload-file in emcc");
      var lazyArray = new LazyUint8Array;
      var properties = {
        isDevice: false,
        contents: lazyArray
      };
    } else {
      var properties = {
        isDevice: false,
        url
      };
    }
    var node = FS.createFile(parent, name, properties, canRead, canWrite);
    // This is a total hack, but I want to get this lazy file code out of the
    // core of MEMFS. If we want to keep this lazy file concept I feel it should
    // be its own thin LAZYFS proxying calls to MEMFS.
    if (properties.contents) {
      node.contents = properties.contents;
    } else if (properties.url) {
      node.contents = null;
      node.url = properties.url;
    }
    // Add a function that defers querying the file size until it is asked the first time.
    Object.defineProperties(node, {
      usedBytes: {
        get: function() {
          return this.contents.length;
        }
      }
    });
    // override each stream op with one that tries to force load the lazy file first
    var stream_ops = {};
    for (const [key, fn] of Object.entries(node.stream_ops)) {
      stream_ops[key] = (...args) => {
        FS.forceLoadFile(node);
        return fn(...args);
      };
    }
    function writeChunks(stream, buffer, offset, length, position) {
      var contents = stream.node.contents;
      if (position >= contents.length) return 0;
      var size = Math.min(contents.length - position, length);
      if (contents.slice) {
        // normal array
        for (var i = 0; i < size; i++) {
          buffer[offset + i] = contents[position + i];
        }
      } else {
        for (var i = 0; i < size; i++) {
          // LazyUint8Array from sync binary XHR
          buffer[offset + i] = contents.get(position + i);
        }
      }
      return size;
    }
    // use a custom read function
    stream_ops.read = (stream, buffer, offset, length, position) => {
      FS.forceLoadFile(node);
      return writeChunks(stream, buffer, offset, length, position);
    };
    // use a custom mmap function
    stream_ops.mmap = (stream, length, position, prot, flags) => {
      FS.forceLoadFile(node);
      var ptr = mmapAlloc(length);
      if (!ptr) {
        throw new FS.ErrnoError(ENOMEM);
      }
      writeChunks(stream, (growMemViews(), HEAP8), ptr, length, position);
      return {
        ptr,
        allocated: true
      };
    };
    node.stream_ops = stream_ops;
    return node;
  }
};

const F_DUPFD = 0;

const F_GETFD = 1;

const F_GETFL = 3;

const F_GETLK = 12;

const F_SETFD = 2;

const F_SETFL = 4;

const F_SETLK = 13;

const F_SETLKW = 14;

const F_UNLCK = 2;

const O_ASYNC = 8192;

const O_DIRECT = 16384;

const O_NOATIME = 262144;

const O_NONBLOCK = 2048;

const AT_FDCWD = -100;

var SYSCALLS = {
  currentUmask: 18,
  calculateAt(dirfd, path, allowEmpty = false) {
    if (PATH.isAbs(path)) {
      return path;
    }
    // relative path
    var dir;
    if (dirfd === AT_FDCWD) {
      dir = FS.cwd();
    } else {
      var dirstream = SYSCALLS.getStreamFromFD(dirfd);
      dir = dirstream.path;
    }
    if (path.length == 0) {
      if (!allowEmpty) {
        throw new FS.ErrnoError(ENOENT);
      }
      return dir;
    }
    return dir + "/" + path;
  },
  writeStat(buf, stat) {
    (growMemViews(), HEAPU32)[((buf) >> 2)] = stat.dev;
    (growMemViews(), HEAPU32)[(((buf) + (4)) >> 2)] = stat.mode;
    (growMemViews(), HEAPU32)[(((buf) + (8)) >> 2)] = stat.nlink;
    (growMemViews(), HEAPU32)[(((buf) + (12)) >> 2)] = stat.uid;
    (growMemViews(), HEAPU32)[(((buf) + (16)) >> 2)] = stat.gid;
    (growMemViews(), HEAPU32)[(((buf) + (20)) >> 2)] = stat.rdev;
    (growMemViews(), HEAP64)[(((buf) + (24)) >> 3)] = BigInt(stat.size);
    (growMemViews(), HEAP32)[(((buf) + (32)) >> 2)] = 4096;
    (growMemViews(), HEAP32)[(((buf) + (36)) >> 2)] = stat.blocks;
    var atime = stat.atime.getTime();
    var mtime = stat.mtime.getTime();
    var ctime = stat.ctime.getTime();
    (growMemViews(), HEAP64)[(((buf) + (40)) >> 3)] = BigInt(Math.floor(atime / 1e3));
    (growMemViews(), HEAPU32)[(((buf) + (48)) >> 2)] = (atime % 1e3) * 1e3 * 1e3;
    (growMemViews(), HEAP64)[(((buf) + (56)) >> 3)] = BigInt(Math.floor(mtime / 1e3));
    (growMemViews(), HEAPU32)[(((buf) + (64)) >> 2)] = (mtime % 1e3) * 1e3 * 1e3;
    (growMemViews(), HEAP64)[(((buf) + (72)) >> 3)] = BigInt(Math.floor(ctime / 1e3));
    (growMemViews(), HEAPU32)[(((buf) + (80)) >> 2)] = (ctime % 1e3) * 1e3 * 1e3;
    (growMemViews(), HEAP64)[(((buf) + (88)) >> 3)] = BigInt(stat.ino);
    return 0;
  },
  writeStatFs(buf, stats) {
    (growMemViews(), HEAPU32)[(((buf) + (4)) >> 2)] = stats.bsize;
    (growMemViews(), HEAPU32)[(((buf) + (60)) >> 2)] = stats.bsize;
    (growMemViews(), HEAP64)[(((buf) + (8)) >> 3)] = BigInt(stats.blocks);
    (growMemViews(), HEAP64)[(((buf) + (16)) >> 3)] = BigInt(stats.bfree);
    (growMemViews(), HEAP64)[(((buf) + (24)) >> 3)] = BigInt(stats.bavail);
    (growMemViews(), HEAP64)[(((buf) + (32)) >> 3)] = BigInt(stats.files);
    (growMemViews(), HEAP64)[(((buf) + (40)) >> 3)] = BigInt(stats.ffree);
    (growMemViews(), HEAPU32)[(((buf) + (48)) >> 2)] = stats.fsid;
    (growMemViews(), HEAPU32)[(((buf) + (64)) >> 2)] = stats.flags;
    // ST_NOSUID
    (growMemViews(), HEAPU32)[(((buf) + (56)) >> 2)] = stats.namelen;
  },
  doMsync(addr, stream, len, flags, offset) {
    if (!FS.isFile(stream.node.mode)) {
      throw new FS.ErrnoError(ENODEV);
    }
    if (flags & MAP_PRIVATE) {
      // MAP_PRIVATE calls need not to be synced back to underlying fs
      return 0;
    }
    var buffer = (growMemViews(), HEAPU8).subarray(addr, addr + len);
    FS.msync(stream, buffer, offset, len, flags);
  },
  getStreamFromFD(fd) {
    var stream = FS.getStreamChecked(fd);
    return stream;
  },
  varargs: undefined,
  getStr(ptr) {
    var ret = UTF8ToString(ptr);
    return ret;
  }
};

var syscallGetVarargI = () => {
  // the `+` prepended here is necessary to convince the JSCompiler that varargs is indeed a number.
  var ret = (growMemViews(), HEAP32)[((+SYSCALLS.varargs) >> 2)];
  SYSCALLS.varargs += 4;
  return ret;
};

function ___syscall_fcntl64(fd, cmd, varargs) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(18, 0, 1, fd, cmd, varargs);
  SYSCALLS.varargs = varargs;
  try {
    var stream = SYSCALLS.getStreamFromFD(fd);
    switch (cmd) {
     case F_DUPFD:
      {
        var arg = syscallGetVarargI();
        if (arg < 0) {
          return -EINVAL;
        }
        while (FS.streams[arg]) {
          arg++;
        }
        var newStream;
        newStream = FS.dupStream(stream, arg);
        return newStream.fd;
      }

     case F_GETFD:
     case F_SETFD:
      return 0;

     // FD_CLOEXEC makes no sense for a single process.
      case F_GETFL:
      return stream.flags;

     case F_SETFL:
      {
        var arg = syscallGetVarargI();
        var mask = O_APPEND | O_ASYNC | O_DIRECT | O_NOATIME | O_NONBLOCK;
        stream.flags = (stream.flags & ~mask) | (arg & mask);
        return 0;
      }

     case F_GETLK:
      {
        var arg = syscallGetVarargP();
        var offset = 0;
        // We're always unlocked.
        (growMemViews(), HEAP16)[(((arg) + (offset)) >> 1)] = F_UNLCK;
        return 0;
      }

     case F_SETLK:
     case F_SETLKW:
      // Pretend that the locking is successful. These are process-level locks,
      // and Emscripten programs are a single process. If we supported linking a
      // filesystem between programs, we'd need to do more here.
      // See https://github.com/emscripten-core/emscripten/issues/23697
      return 0;
    }
    return -EINVAL;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_fstat64(fd, buf) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(19, 0, 1, fd, buf);
  try {
    return SYSCALLS.writeStat(buf, FS.fstat(fd));
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

const DT_CHR = 2;

const DT_DIR = 4;

const DT_LNK = 10;

const DT_REG = 8;

function ___syscall_getdents64(fd, dirp, count) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(20, 0, 1, fd, dirp, count);
  try {
    var stream = SYSCALLS.getStreamFromFD(fd);
    stream.getdents ||= FS.readdir(stream.path);
    var struct_size = 280;
    var pos = 0;
    var off = FS.llseek(stream, 0, SEEK_CUR);
    var startIdx = Math.floor(off / struct_size);
    var endIdx = Math.min(stream.getdents.length, startIdx + Math.floor(count / struct_size));
    for (var idx = startIdx; idx < endIdx; idx++) {
      var id;
      var type;
      var name = stream.getdents[idx];
      if (name === ".") {
        id = stream.node.id;
        type = DT_DIR;
      } else if (name === "..") {
        var lookup = FS.lookupPath(stream.path, {
          parent: true
        });
        id = lookup.node.id;
        type = DT_DIR;
      } else {
        var child;
        try {
          child = FS.lookupNode(stream.node, name);
        } catch (e) {
          // If the entry is not a directory, file, or symlink, nodefs
          // lookupNode will raise EINVAL. Skip these and continue.
          if (e?.errno === EINVAL) {
            continue;
          }
          throw e;
        }
        id = child.id;
        type = FS.isChrdev(child.mode) ? DT_CHR : // character device.
        FS.isDir(child.mode) ? DT_DIR : // directory
        FS.isLink(child.mode) ? DT_LNK : // symbolic link.
        DT_REG;
      }
      (growMemViews(), HEAP64)[((dirp + pos) >> 3)] = BigInt(id);
      (growMemViews(), HEAP64)[(((dirp + pos) + (8)) >> 3)] = BigInt((idx + 1) * struct_size);
      (growMemViews(), HEAP16)[(((dirp + pos) + (16)) >> 1)] = 280;
      (growMemViews(), HEAP8)[(dirp + pos) + (18)] = type;
      stringToUTF8(name, dirp + pos + 19, NAME_MAX + 1);
      pos += struct_size;
    }
    FS.llseek(stream, idx * struct_size, SEEK_SET);
    return pos;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

const FIONBIO = 21537;

const FIONREAD = 21531;

const NCCS = 32;

const TCFLSH = 21515;

const TCGETA = 21509;

const TCGETS = 21505;

const TCSETA = 21510;

const TCSETAF = 21512;

const TCSETAW = 21511;

const TCSETS = 21506;

const TCSETSF = 21508;

const TCSETSW = 21507;

const TIOCGPGRP = 21519;

const TIOCGWINSZ = 21523;

const TIOCSPGRP = 21520;

const TIOCSWINSZ = 21524;

function ___syscall_ioctl(fd, op, varargs) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(21, 0, 1, fd, op, varargs);
  SYSCALLS.varargs = varargs;
  try {
    var stream = SYSCALLS.getStreamFromFD(fd);
    switch (op) {
     case TCGETA:
      {
        if (!stream.tty) return -ENOTTY;
        return 0;
      }

     case TCGETS:
      {
        if (!stream.tty) return -ENOTTY;
        if (stream.tty.ops.ioctl_tcgets) {
          var termios = stream.tty.ops.ioctl_tcgets(stream);
          var argp = syscallGetVarargP();
          (growMemViews(), HEAP32)[((argp) >> 2)] = termios.c_iflag || 0;
          (growMemViews(), HEAP32)[(((argp) + (4)) >> 2)] = termios.c_oflag || 0;
          (growMemViews(), HEAP32)[(((argp) + (8)) >> 2)] = termios.c_cflag || 0;
          (growMemViews(), HEAP32)[(((argp) + (12)) >> 2)] = termios.c_lflag || 0;
          for (var i = 0; i < NCCS; i++) {
            (growMemViews(), HEAP8)[(argp + i) + (17)] = termios.c_cc[i] || 0;
          }
          return 0;
        }
        return 0;
      }

     case TCSETA:
     case TCSETAW:
     case TCSETAF:
      {
        if (!stream.tty) return -ENOTTY;
        return 0;
      }

     case TCSETS:
     case TCSETSW:
     case TCSETSF:
      {
        if (!stream.tty) return -ENOTTY;
        if (stream.tty.ops.ioctl_tcsets) {
          var argp = syscallGetVarargP();
          var c_iflag = (growMemViews(), HEAP32)[((argp) >> 2)];
          var c_oflag = (growMemViews(), HEAP32)[(((argp) + (4)) >> 2)];
          var c_cflag = (growMemViews(), HEAP32)[(((argp) + (8)) >> 2)];
          var c_lflag = (growMemViews(), HEAP32)[(((argp) + (12)) >> 2)];
          var c_cc = [];
          for (var i = 0; i < NCCS; i++) {
            c_cc.push((growMemViews(), HEAP8)[(argp + i) + (17)]);
          }
          return stream.tty.ops.ioctl_tcsets(stream.tty, op, {
            c_iflag,
            c_oflag,
            c_cflag,
            c_lflag,
            c_cc
          });
        }
        return 0;
      }

     case TIOCGPGRP:
      {
        if (!stream.tty) return -ENOTTY;
        var argp = syscallGetVarargP();
        (growMemViews(), HEAP32)[((argp) >> 2)] = 0;
        return 0;
      }

     case TIOCSPGRP:
      {
        if (!stream.tty) return -ENOTTY;
        return -EINVAL;
      }

     case FIONBIO:
     case FIONREAD:
      {
        var argp = syscallGetVarargP();
        return FS.ioctl(stream, op, argp);
      }

     case TIOCGWINSZ:
      {
        // TODO: in theory we should write to the winsize struct that gets
        // passed in, but for now musl doesn't read anything on it
        if (!stream.tty) return -ENOTTY;
        if (stream.tty.ops.ioctl_tiocgwinsz) {
          var winsize = stream.tty.ops.ioctl_tiocgwinsz(stream.tty);
          var argp = syscallGetVarargP();
          (growMemViews(), HEAP16)[((argp) >> 1)] = winsize[0];
          (growMemViews(), HEAP16)[(((argp) + (2)) >> 1)] = winsize[1];
        }
        return 0;
      }

     case TIOCSWINSZ:
      {
        // TODO: technically, this ioctl call should change the window size.
        // but, since emscripten doesn't have any concept of a terminal window
        // yet, we'll just silently throw it away as we do TIOCGWINSZ
        if (!stream.tty) return -ENOTTY;
        return 0;
      }

     case TCFLSH:
      {
        if (!stream.tty) return -ENOTTY;
        return 0;
      }

     default:
      return -EINVAL;
    }
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_lstat64(path, buf) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(22, 0, 1, path, buf);
  try {
    path = SYSCALLS.getStr(path);
    return SYSCALLS.writeStat(buf, FS.lstat(path));
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_mkdirat(dirfd, path, mode) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(23, 0, 1, dirfd, path, mode);
  try {
    path = SYSCALLS.getStr(path);
    path = SYSCALLS.calculateAt(dirfd, path);
    mode &= ~SYSCALLS.currentUmask;
    FS.mkdir(path, mode);
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

const AT_EMPTY_PATH = 4096;

const AT_NO_AUTOMOUNT = 2048;

const AT_SYMLINK_NOFOLLOW = 256;

function ___syscall_newfstatat(dirfd, path, buf, flags) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(24, 0, 1, dirfd, path, buf, flags);
  try {
    path = SYSCALLS.getStr(path);
    var nofollow = flags & AT_SYMLINK_NOFOLLOW;
    var allowEmpty = flags & AT_EMPTY_PATH;
    flags = flags & (~(AT_SYMLINK_NOFOLLOW | AT_EMPTY_PATH | AT_NO_AUTOMOUNT));
    path = SYSCALLS.calculateAt(dirfd, path, allowEmpty);
    return SYSCALLS.writeStat(buf, nofollow ? FS.lstat(path) : FS.stat(path));
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_openat(dirfd, path, flags, varargs) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(25, 0, 1, dirfd, path, flags, varargs);
  SYSCALLS.varargs = varargs;
  try {
    path = SYSCALLS.getStr(path);
    path = SYSCALLS.calculateAt(dirfd, path);
    var mode = varargs ? syscallGetVarargI() : 0;
    if (flags & O_CREAT) {
      mode &= ~SYSCALLS.currentUmask;
    }
    return FS.open(path, flags, mode).fd;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_renameat(olddirfd, oldpath, newdirfd, newpath) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(26, 0, 1, olddirfd, oldpath, newdirfd, newpath);
  try {
    oldpath = SYSCALLS.getStr(oldpath);
    newpath = SYSCALLS.getStr(newpath);
    oldpath = SYSCALLS.calculateAt(olddirfd, oldpath);
    newpath = SYSCALLS.calculateAt(newdirfd, newpath);
    FS.rename(oldpath, newpath);
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_rmdir(path) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(27, 0, 1, path);
  try {
    path = SYSCALLS.getStr(path);
    FS.rmdir(path);
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

function ___syscall_stat64(path, buf) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(28, 0, 1, path, buf);
  try {
    path = SYSCALLS.getStr(path);
    return SYSCALLS.writeStat(buf, FS.stat(path));
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

const AT_REMOVEDIR = 512;

function ___syscall_unlinkat(dirfd, path, flags) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(29, 0, 1, dirfd, path, flags);
  try {
    path = SYSCALLS.getStr(path);
    path = SYSCALLS.calculateAt(dirfd, path);
    if (!flags) {
      FS.unlink(path);
    } else if (flags === AT_REMOVEDIR) {
      FS.rmdir(path);
    } else {
      return -EINVAL;
    }
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return -e.errno;
  }
}

var __abort_js = () => abort("");

var __emscripten_init_main_thread_js = tb => {
  var can_block = !ENVIRONMENT_IS_WEB;
  // Feature detect whether the main thread can block.
  try {
    Atomics.wait((growMemViews(), HEAP32), 0, 0, 0);
    can_block = true;
  } catch (e) {}
  // Pass the thread address to the native code where they are stored in wasm
  // globals which act as a form of TLS. Global constructors trying
  // to access this value will read the wrong value, but that is UB anyway.
  __emscripten_thread_init(tb, /*is_main=*/ !ENVIRONMENT_IS_WORKER, /*is_runtime=*/ 1, can_block, /*default_stacksize=*/ 65536, /*start_profiling=*/ false);
  PThread.threadInitTLS();
};

var __emscripten_notify_mailbox_postmessage = (targetThread, currThreadId) => {
  if (targetThread == currThreadId) {
    setTimeout(checkMailbox);
  } else if (ENVIRONMENT_IS_PTHREAD) {
    postMessage({
      targetThread,
      cmd: CMD_CHECK_MAILBOX
    });
  } else {
    var worker = PThread.pthreads[targetThread];
    if (!worker) {
      return;
    }
    worker.postMessage({
      cmd: CMD_CHECK_MAILBOX
    });
  }
};

var proxiedJSCallArgs = [];

var __emscripten_receive_on_main_thread_js = (funcIndex, emAsmAddr, callingThread, bufSize, args, ctx, ctxArgs) => {
  // Sometimes we need to backproxy events to the calling thread (e.g.
  // HTML5 DOM events handlers such as
  // emscripten_set_mousemove_callback()), so keep track in a globally
  // accessible variable about the thread that initiated the proxying.
  proxiedJSCallArgs.length = 0;
  var b = ((args) >> 3);
  var end = ((args + bufSize) >> 3);
  while (b < end) {
    var arg;
    if ((growMemViews(), HEAP64)[b++]) {
      // It's a BigInt.
      arg = (growMemViews(), HEAP64)[b++];
    } else {
      // It's a Number.
      arg = (growMemViews(), HEAPF64)[b++];
    }
    proxiedJSCallArgs.push(arg);
  }
  // Proxied JS library funcs use funcIndex and EM_ASM functions use emAsmAddr
  var func = emAsmAddr ? ASM_CONSTS[emAsmAddr] : proxiedFunctionTable[funcIndex];
  PThread.currentProxiedOperationCallerThread = callingThread;
  var rtn = func(...proxiedJSCallArgs);
  PThread.currentProxiedOperationCallerThread = 0;
  var coerceRtn = rtn => rtn;
  if (ctx) {
    // A PROXY_SYNC_ASYNC / PROXY_PROMISE function may complete synchronously
    // with a plain value, so we cannot just do `rtn.then(..)` here.
    Promise.resolve(rtn).then(resolvedRtn => __emscripten_run_js_on_main_thread_done(ctx, ctxArgs, coerceRtn(resolvedRtn), true), () => __emscripten_run_js_on_main_thread_done(ctx, ctxArgs, 0, false));
    return;
  }
  rtn = coerceRtn(rtn);
  return rtn;
};

var __emscripten_thread_cleanup = thread => {
  // Called when a thread needs to be cleaned up so it can be reused.
  // A thread is considered reusable when it either returns from its
  // entry point, calls pthread_exit, or acts upon a cancellation.
  // Detached threads are responsible for calling this themselves,
  // otherwise pthread_join is responsible for calling this.
  if (!ENVIRONMENT_IS_PTHREAD) cleanupThread(thread); else postMessage({
    cmd: CMD_CLEANUP_THREAD,
    thread
  });
};

var __emscripten_thread_set_strongref = thread => {
  // Called when a thread needs to be strongly referenced.
  // Currently only used for:
  // - keeping the "main" thread alive in PROXY_TO_PTHREAD mode;
  // - crashed threads that need to propagate the uncaught exception
  //   back to the main thread.
  if (ENVIRONMENT_IS_NODE) {
    var worker = PThread.pthreads[thread];
    worker.ref();
    // Also, record that we called strongref, in case this function is called
    // bafore the 'loaded' callback from the thread (where we would normally
    // `unref` it.
    worker.strongref = 1;
  }
};

var __emscripten_throw_longjmp = () => {
  throw new EmscriptenSjLj;
};

const INT53_MAX = 9007199254740992;

const INT53_MIN = -9007199254740992;

var bigintToI53Checked = num => (num < INT53_MIN || num > INT53_MAX) ? NaN : Number(num);

var MONTH_DAYS_LEAP_CUMULATIVE = [ 0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335 ];

var MONTH_DAYS_REGULAR_CUMULATIVE = [ 0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334 ];

var isLeapYear = year => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

var ydayFromDate = date => {
  var leap = isLeapYear(date.getFullYear());
  var monthDaysCumulative = (leap ? MONTH_DAYS_LEAP_CUMULATIVE : MONTH_DAYS_REGULAR_CUMULATIVE);
  var yday = monthDaysCumulative[date.getMonth()] + date.getDate() - 1;
  // -1 since it's days since Jan 1
  return yday;
};

function __localtime_js(time, tmPtr) {
  time = bigintToI53Checked(time);
  var date = new Date(time * 1e3);
  if (isNaN(date.getTime())) {
    return 1;
  }
  (growMemViews(), HEAP32)[((tmPtr) >> 2)] = date.getSeconds();
  (growMemViews(), HEAP32)[(((tmPtr) + (4)) >> 2)] = date.getMinutes();
  (growMemViews(), HEAP32)[(((tmPtr) + (8)) >> 2)] = date.getHours();
  (growMemViews(), HEAP32)[(((tmPtr) + (12)) >> 2)] = date.getDate();
  (growMemViews(), HEAP32)[(((tmPtr) + (16)) >> 2)] = date.getMonth();
  (growMemViews(), HEAP32)[(((tmPtr) + (20)) >> 2)] = date.getFullYear() - 1900;
  (growMemViews(), HEAP32)[(((tmPtr) + (24)) >> 2)] = date.getDay();
  var yday = ydayFromDate(date) | 0;
  (growMemViews(), HEAP32)[(((tmPtr) + (28)) >> 2)] = yday;
  (growMemViews(), HEAP32)[(((tmPtr) + (36)) >> 2)] = -(date.getTimezoneOffset() * 60);
  // Attention: DST is in December in South, and some regions don't have DST at all.
  var start = new Date(date.getFullYear(), 0, 1);
  var summerOffset = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
  var winterOffset = start.getTimezoneOffset();
  var dst = (summerOffset != winterOffset && date.getTimezoneOffset() == Math.min(winterOffset, summerOffset)) | 0;
  (growMemViews(), HEAP32)[(((tmPtr) + (32)) >> 2)] = dst;
  return 0;
}

function __mktime_js(tmPtr) {
  var ret = ((() => {
    var date = new Date((growMemViews(), HEAP32)[(((tmPtr) + (20)) >> 2)] + 1900, (growMemViews(), 
    HEAP32)[(((tmPtr) + (16)) >> 2)], (growMemViews(), HEAP32)[(((tmPtr) + (12)) >> 2)], (growMemViews(), 
    HEAP32)[(((tmPtr) + (8)) >> 2)], (growMemViews(), HEAP32)[(((tmPtr) + (4)) >> 2)], (growMemViews(), 
    HEAP32)[((tmPtr) >> 2)], 0);
    if (isNaN(date.getTime())) {
      return -1;
    }
    // There's an ambiguous hour when the time goes back; the tm_isdst field is
    // used to disambiguate it.  Date() basically guesses, so we fix it up if it
    // guessed wrong, or fill in tm_isdst with the guess if it's -1.
    var dst = (growMemViews(), HEAP32)[(((tmPtr) + (32)) >> 2)];
    var guessedOffset = date.getTimezoneOffset();
    var start = new Date(date.getFullYear(), 0, 1);
    var summerOffset = new Date(date.getFullYear(), 6, 1).getTimezoneOffset();
    var winterOffset = start.getTimezoneOffset();
    var dstOffset = Math.min(winterOffset, summerOffset);
    // DST is in December in South
    if (dst < 0) {
      // Attention: some regions don't have DST at all.
      dst = Number(summerOffset != winterOffset && dstOffset == guessedOffset);
    } else if ((dst > 0) != (dstOffset == guessedOffset)) {
      var nonDstOffset = Math.max(winterOffset, summerOffset);
      var trueOffset = dst > 0 ? dstOffset : nonDstOffset;
      // Don't try setMinutes(date.getMinutes() + ...) -- it's messed up.
      date.setTime(date.getTime() + (trueOffset - guessedOffset) * 6e4);
      if (isNaN(date.getTime())) {
        return -1;
      }
    }
    (growMemViews(), HEAP32)[(((tmPtr) + (32)) >> 2)] = dst;
    (growMemViews(), HEAP32)[(((tmPtr) + (24)) >> 2)] = date.getDay();
    var yday = ydayFromDate(date) | 0;
    (growMemViews(), HEAP32)[(((tmPtr) + (28)) >> 2)] = yday;
    // To match expected behavior, update fields from date
    (growMemViews(), HEAP32)[((tmPtr) >> 2)] = date.getSeconds();
    (growMemViews(), HEAP32)[(((tmPtr) + (4)) >> 2)] = date.getMinutes();
    (growMemViews(), HEAP32)[(((tmPtr) + (8)) >> 2)] = date.getHours();
    (growMemViews(), HEAP32)[(((tmPtr) + (12)) >> 2)] = date.getDate();
    (growMemViews(), HEAP32)[(((tmPtr) + (16)) >> 2)] = date.getMonth();
    (growMemViews(), HEAP32)[(((tmPtr) + (20)) >> 2)] = date.getYear();
    // Return time in seconds
    return date.getTime() / 1e3;
  }))();
  return BigInt(ret);
}

const TZNAME_MAX = 16;

var __tzset_js = (timezone, daylight, std_name, dst_name) => {
  // TODO: Use (malleable) environment variables instead of system settings.
  var currentYear = (new Date).getFullYear();
  var winter = new Date(currentYear, 0, 1);
  var summer = new Date(currentYear, 6, 1);
  var winterOffset = winter.getTimezoneOffset();
  var summerOffset = summer.getTimezoneOffset();
  // Local standard timezone offset. Local standard time is not adjusted for
  // daylight savings.  This code uses the fact that getTimezoneOffset returns
  // a greater value during Standard Time versus Daylight Saving Time (DST).
  // Thus it determines the expected output during Standard Time, and it
  // compares whether the output of the given date the same (Standard) or less
  // (DST).
  var stdTimezoneOffset = Math.max(winterOffset, summerOffset);
  // timezone is specified as seconds west of UTC ("The external variable
  // `timezone` shall be set to the difference, in seconds, between
  // Coordinated Universal Time (UTC) and local standard time."), the same
  // as returned by stdTimezoneOffset.
  // See http://pubs.opengroup.org/onlinepubs/009695399/functions/tzset.html
  (growMemViews(), HEAPU32)[((timezone) >> 2)] = stdTimezoneOffset * 60;
  (growMemViews(), HEAP32)[((daylight) >> 2)] = Number(winterOffset != summerOffset);
  var extractZone = timezoneOffset => {
    // Why inverse sign?
    // Read here https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/getTimezoneOffset
    var sign = timezoneOffset >= 0 ? "-" : "+";
    var absOffset = Math.abs(timezoneOffset);
    var hours = String(Math.floor(absOffset / 60)).padStart(2, "0");
    var minutes = String(absOffset % 60).padStart(2, "0");
    return `UTC${sign}${hours}${minutes}`;
  };
  var winterName = extractZone(winterOffset);
  var summerName = extractZone(summerOffset);
  if (summerOffset < winterOffset) {
    // Northern hemisphere
    stringToUTF8(winterName, std_name, TZNAME_MAX + 1);
    stringToUTF8(summerName, dst_name, TZNAME_MAX + 1);
  } else {
    stringToUTF8(winterName, dst_name, TZNAME_MAX + 1);
    stringToUTF8(summerName, std_name, TZNAME_MAX + 1);
  }
};

const __WASI_CLOCKID_REALTIME = 0;

const __WASI_CLOCKID_THREAD_CPUTIME_ID = 3;

var checkWasiClock = clock_id => clock_id >= __WASI_CLOCKID_REALTIME && clock_id <= __WASI_CLOCKID_THREAD_CPUTIME_ID;

const nowIsMonotonic = 1;

var _emscripten_date_now = () => Date.now();

function _clock_time_get(clk_id, ignored_precision, ptime) {
  ignored_precision = bigintToI53Checked(ignored_precision);
  if (!checkWasiClock(clk_id)) {
    return EINVAL;
  }
  var now;
  // all wasi clocks but realtime are monotonic
  if (clk_id === __WASI_CLOCKID_REALTIME) {
    now = _emscripten_date_now();
  } else if (nowIsMonotonic) {
    now = _emscripten_get_now();
  } else {
    return ENOSYS;
  }
  // "now" is in ms, and wasi times are in ns.
  var nsec = Math.round(now * 1e6);
  (growMemViews(), HEAP64)[((ptime) >> 3)] = BigInt(nsec);
  return 0;
}

var readEmAsmArgsArray = [];

var readEmAsmArgs = (sigPtr, buf) => {
  readEmAsmArgsArray.length = 0;
  var ch;
  // Most arguments are i32s, so shift the buffer pointer so it is a plain
  // index into HEAP32.
  while (ch = (growMemViews(), HEAPU8)[sigPtr++]) {
    // Floats are always passed as doubles, so all types except for 'i'
    // are 8 bytes and require alignment.
    var wide = (ch != 105);
    wide &= (ch != 112);
    buf += wide && (buf % 8) ? 4 : 0;
    readEmAsmArgsArray.push(// Special case for pointers under wasm64 or CAN_ADDRESS_2GB mode.
    ch == 112 ? (growMemViews(), HEAPU32)[((buf) >> 2)] : ch == 106 ? (growMemViews(), 
    HEAP64)[((buf) >> 3)] : ch == 105 ? (growMemViews(), HEAP32)[((buf) >> 2)] : (growMemViews(), 
    HEAPF64)[((buf) >> 3)]);
    buf += wide ? 8 : 4;
  }
  return readEmAsmArgsArray;
};

var runEmAsmFunction = (code, sigPtr, argbuf) => {
  var args = readEmAsmArgs(sigPtr, argbuf);
  return ASM_CONSTS[code](...args);
};

var _emscripten_asm_const_int = (code, sigPtr, argbuf) => runEmAsmFunction(code, sigPtr, argbuf);

var _emscripten_check_blocking_allowed = () => {};

var _emscripten_exit_with_live_runtime = () => {
  runtimeKeepalivePush();
  throw "unwind";
};

var alignMemory = (size, alignment) => Math.ceil(size / alignment) * alignment;

var getHeapMax = () => // Stay one Wasm page short of 4GB: while e.g. Chrome is able to allocate
// full 4GB Wasm memories, the size will wrap back to 0 bytes in Wasm side
// for any code that deals with heap sizes, which would require special
// casing all heap size related code to treat 0 specially.
2147483648;

var growMemory = size => {
  var oldHeapSize = wasmMemory.buffer.byteLength;
  var pages = ((size - oldHeapSize + 65535) / 65536) | 0;
  try {
    // round size grow request up to wasm page size (fixed 64KB per spec)
    wasmMemory.grow(pages);
    // .grow() takes a delta compared to the previous size
    updateMemoryViews();
    return 1;
  } catch (e) {}
};

var _emscripten_resize_heap = requestedSize => {
  var oldSize = (growMemViews(), HEAPU8).length;
  // With CAN_ADDRESS_2GB or MEMORY64, pointers are already unsigned.
  requestedSize >>>= 0;
  // With multithreaded builds, races can happen (another thread might increase the size
  // in between), so return a failure, and let the caller retry.
  if (requestedSize <= oldSize) {
    return false;
  }
  // Memory resize rules:
  // 1.  Always increase heap size to at least the requested size, rounded up
  //     to next page multiple.
  // 2a. If MEMORY_GROWTH_LINEAR_STEP == -1, excessively resize the heap
  //     geometrically: increase the heap size according to
  //     MEMORY_GROWTH_GEOMETRIC_STEP factor (default +20%), At most
  //     overreserve by MEMORY_GROWTH_GEOMETRIC_CAP bytes (default 96MB).
  // 2b. If MEMORY_GROWTH_LINEAR_STEP != -1, excessively resize the heap
  //     linearly: increase the heap size by at least
  //     MEMORY_GROWTH_LINEAR_STEP bytes.
  // 3.  Max size for the heap is capped at 2048MB-WASM_PAGE_SIZE, or by
  //     MAXIMUM_MEMORY, or by ASAN limit, depending on which is smallest
  // 4.  If we were unable to allocate as much memory, it may be due to
  //     over-eager decision to excessively reserve due to (3) above.
  //     Hence if an allocation fails, cut down on the amount of excess
  //     growth, in an attempt to succeed to perform a smaller allocation.
  // A limit is set for how much we can grow. We should not exceed that
  // (the wasm binary specifies it, so if we tried, we'd fail anyhow).
  var maxHeapSize = getHeapMax();
  if (requestedSize > maxHeapSize) {
    return false;
  }
  // Loop through potential heap size increases. If we attempt a too eager
  // reservation that fails, cut down on the attempted size and reserve a
  // smaller bump instead. (max 3 times, chosen somewhat arbitrarily)
  for (var cutDown = 1; cutDown <= 4; cutDown *= 2) {
    var overGrownHeapSize = oldSize * (1 + .2 / cutDown);
    // ensure geometric growth
    // but limit overreserving (default to capping at +96MB overgrowth at most)
    overGrownHeapSize = Math.min(overGrownHeapSize, requestedSize + 100663296);
    var newSize = Math.min(maxHeapSize, alignMemory(Math.max(requestedSize, overGrownHeapSize), 65536));
    var replacement = growMemory(newSize);
    if (replacement) {
      return true;
    }
  }
  return false;
};

var _emscripten_set_main_loop_arg = (func, arg, fps, simulateInfiniteLoop) => {
  var iterFunc = () => getWasmTableEntry(func)(arg);
  setMainLoop(iterFunc, fps, simulateInfiniteLoop, arg);
};

var ENV = {};

var getExecutableName = () => thisProgram;

var getEnvStrings = () => {
  if (!getEnvStrings.strings) {
    // Default values.
    var lang = (globalThis.navigator?.language ?? "C").replace("-", "_") + ".UTF-8";
    var env = {
      "USER": "web_user",
      "LOGNAME": "web_user",
      "PATH": "/",
      "PWD": "/",
      "HOME": "/home/web_user",
      "LANG": lang,
      "_": getExecutableName()
    };
    // Apply the user-provided values, if any.
    for (var x in ENV) {
      // x is a key in ENV; if ENV[x] is undefined, that means it was
      // explicitly set to be so. We allow user code to do that to
      // force variables with default values to remain unset.
      if (ENV[x] === undefined) delete env[x]; else env[x] = ENV[x];
    }
    var strings = [];
    for (var x in env) {
      strings.push(`${x}=${env[x]}`);
    }
    getEnvStrings.strings = strings;
  }
  return getEnvStrings.strings;
};

function _environ_get(__environ, environ_buf) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(30, 0, 1, __environ, environ_buf);
  var bufSize = 0;
  var envp = 0;
  for (var string of getEnvStrings()) {
    var ptr = environ_buf + bufSize;
    (growMemViews(), HEAPU32)[(((__environ) + (envp)) >> 2)] = ptr;
    bufSize += stringToUTF8(string, ptr, Infinity) + 1;
    envp += 4;
  }
  return 0;
}

function _environ_sizes_get(penviron_count, penviron_buf_size) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(31, 0, 1, penviron_count, penviron_buf_size);
  var strings = getEnvStrings();
  (growMemViews(), HEAPU32)[((penviron_count) >> 2)] = strings.length;
  var bufSize = 0;
  for (var string of strings) {
    bufSize += lengthBytesUTF8(string) + 1;
  }
  (growMemViews(), HEAPU32)[((penviron_buf_size) >> 2)] = bufSize;
  return 0;
}

function _fd_close(fd) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(32, 0, 1, fd);
  try {
    var stream = SYSCALLS.getStreamFromFD(fd);
    FS.close(stream);
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return e.errno;
  }
}

const EWOULDBLOCK = 6;

/** @param {number=} offset */ var doReadv = (stream, iov, iovcnt, offset) => {
  var ret = 0;
  for (var i = 0; i < iovcnt; i++) {
    var ptr = (growMemViews(), HEAPU32)[((iov) >> 2)];
    var len = (growMemViews(), HEAPU32)[(((iov) + (4)) >> 2)];
    iov += 8;
    try {
      var curr = FS.read(stream, (growMemViews(), HEAP8), ptr, len, offset);
    } catch (e) {
      // On a non-blocking stream a subsequent read may would-block after we
      // already gathered data. POSIX readv is a single gather-read: return
      // what we have rather than failing the whole call.
      if (ret > 0 && e instanceof FS.ErrnoError && (e.errno == EAGAIN || e.errno == EWOULDBLOCK)) {
        break;
      }
      throw e;
    }
    if (curr < 0) return -1;
    ret += curr;
    if (curr < len) break;
    // nothing more to read
    if (typeof offset !== "undefined") {
      offset += curr;
    }
  }
  return ret;
};

function _fd_read(fd, iov, iovcnt, pnum) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(33, 0, 1, fd, iov, iovcnt, pnum);
  try {
    var stream = SYSCALLS.getStreamFromFD(fd);
    var num = doReadv(stream, iov, iovcnt);
    (growMemViews(), HEAPU32)[((pnum) >> 2)] = num;
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return e.errno;
  }
}

function _fd_seek(fd, offset, whence, newOffset) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(34, 0, 1, fd, offset, whence, newOffset);
  offset = bigintToI53Checked(offset);
  try {
    if (isNaN(offset)) return EFBIG;
    var stream = SYSCALLS.getStreamFromFD(fd);
    FS.llseek(stream, offset, whence);
    (growMemViews(), HEAP64)[((newOffset) >> 3)] = BigInt(stream.position);
    if (stream.getdents && !offset && whence === SEEK_SET) stream.getdents = null;
    // reset readdir state
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return e.errno;
  }
}

/** @param {number=} offset */ var doWritev = (stream, iov, iovcnt, offset) => {
  // Gather all iovecs into one contiguous buffer and issue a single
  // FS.write, matching POSIX writev's single gather-write semantics (as
  // __syscall_sendmsg already does). Per-iovec writes fragment a stream
  // socket send into multiple segments, breaking stream byte semantics.
  if (iovcnt == 1) {
    // Single iovec: write directly from HEAP8, no gather buffer needed.
    return FS.write(stream, (growMemViews(), HEAP8), (growMemViews(), HEAPU32)[((iov) >> 2)], (growMemViews(), 
    HEAPU32)[(((iov) + (4)) >> 2)], offset);
  }
  var total = 0;
  for (var i = 0, p = iov; i < iovcnt; i++, p += 8) {
    total += (growMemViews(), HEAPU32)[(((p) + (4)) >> 2)];
  }
  var view = new Uint8Array(total);
  var voff = 0;
  for (var i = 0; i < iovcnt; i++, iov += 8) {
    var ptr = (growMemViews(), HEAPU32)[((iov) >> 2)];
    var len = (growMemViews(), HEAPU32)[(((iov) + (4)) >> 2)];
    view.set((growMemViews(), HEAPU8).subarray(ptr, ptr + len), voff);
    voff += len;
  }
  return FS.write(stream, view, 0, total, offset);
};

function _fd_write(fd, iov, iovcnt, pnum) {
  if (ENVIRONMENT_IS_PTHREAD) return proxyToMainThread(35, 0, 1, fd, iov, iovcnt, pnum);
  try {
    var stream = SYSCALLS.getStreamFromFD(fd);
    var num = doWritev(stream, iov, iovcnt);
    (growMemViews(), HEAPU32)[((pnum) >> 2)] = num;
    return 0;
  } catch (e) {
    if (typeof FS === "undefined" || !(e.name === "ErrnoError")) throw e;
    return e.errno;
  }
}

var _emscripten_glBindTexture = (target, texture) => {
  GLctx.bindTexture(target, GL.textures[texture]);
};

var _emscripten_glBlendFunc = (x0, x1) => GLctx.blendFunc(x0, x1);

var _emscripten_glClear = x0 => GLctx.clear(x0);

var _emscripten_glClearColor = (x0, x1, x2, x3) => GLctx.clearColor(x0, x1, x2, x3);

var _emscripten_glClearDepth = depth => GLctx.clearDepth(depth);

var _emscripten_glColorPointer = (size, type, stride, pointer) => {
  GLImmediate.setClientAttribute(GL_IMMEDIATE_COLOR, size, type, stride, pointer);
};

var _emscripten_glDeleteTextures = (n, textures) => {
  for (var i = 0; i < n; i++) {
    var id = (growMemViews(), HEAP32)[(((textures) + (i * 4)) >> 2)];
    var texture = GL.textures[id];
    // GL spec: "glDeleteTextures silently ignores 0s and names that do not
    // correspond to existing textures".
    if (!texture) continue;
    GLctx.deleteTexture(texture);
    texture.name = 0;
    GL.textures[id] = null;
  }
};

var _emscripten_glDepthFunc = x0 => GLctx.depthFunc(x0);

var _emscripten_glDisableClientState = cap => {
  var attrib = GLEmulation.getAttributeFromCapability(cap);
  if (attrib === null) {
    return;
  }
  if (GLImmediate.enabledClientAttributes[attrib]) {
    GLImmediate.enabledClientAttributes[attrib] = false;
    GLImmediate.totalEnabledClientAttributes--;
    GLImmediate.currentRenderer = null;
    // Will need to change current renderer, since the set of active vertex pointers changed.
    if (GLEmulation.currentVao) delete GLEmulation.currentVao.enabledClientStates[cap];
    GLImmediate.modifiedClientAttributes = true;
  }
};

var _emscripten_glDrawArrays = (mode, first, count) => {
  if (GLImmediate.totalEnabledClientAttributes == 0 && mode <= GL_TRIANGLE_FAN) {
    GLctx.drawArrays(mode, first, count);
    return;
  }
  GLImmediate.prepareClientAttributes(count, false);
  GLImmediate.mode = mode;
  if (!GLctx.currentArrayBufferBinding) {
    GLImmediate.vertexData = (growMemViews(), HEAPF32).subarray(((GLImmediate.vertexPointer) >> 2), ((GLImmediate.vertexPointer + (first + count) * GLImmediate.stride) >> 2));
    // XXX assuming float
    GLImmediate.firstVertex = first;
    GLImmediate.lastVertex = first + count;
  }
  GLImmediate.flush(null, first);
  GLImmediate.mode = -1;
};

var _emscripten_glEnableClientState = cap => {
  var attrib = GLEmulation.getAttributeFromCapability(cap);
  if (attrib === null) {
    return;
  }
  if (!GLImmediate.enabledClientAttributes[attrib]) {
    GLImmediate.enabledClientAttributes[attrib] = true;
    GLImmediate.totalEnabledClientAttributes++;
    GLImmediate.currentRenderer = null;
    // Will need to change current renderer, since the set of active vertex pointers changed.
    if (GLEmulation.currentVao) GLEmulation.currentVao.enabledClientStates[cap] = 1;
    GLImmediate.modifiedClientAttributes = true;
  }
};

var _emscripten_glFlush = () => GLctx.flush();

var _emscripten_glFrontFace = x0 => GLctx.frontFace(x0);

var _emscripten_glGenTextures = (n, textures) => {
  GL.genObject(n, textures, "createTexture", GL.textures);
};

var _emscripten_glLoadIdentity = () => {
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrixLib.mat4.identity(GLImmediate.matrix[GLImmediate.currentMatrix]);
};

const GL_PROJECTION = 5889;

var _emscripten_glMatrixMode = mode => {
  if (mode == GL_MODELVIEW) {
    GLImmediate.currentMatrix = 0;
  } else if (mode == GL_PROJECTION) {
    GLImmediate.currentMatrix = 1;
  } else if (mode == GL_TEXTURE) {
    GLImmediate.useTextureMatrix = true;
    GLImmediate.currentMatrix = 2 + GLImmediate.TexEnvJIT.getActiveTexture();
  } else {
    throw `Wrong mode ${mode} passed to glMatrixMode`;
  }
};

var _emscripten_glOrtho = (left, right, bottom, top_, nearVal, farVal) => {
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrixLib.mat4.multiply(GLImmediate.matrix[GLImmediate.currentMatrix], GLImmediate.matrixLib.mat4.ortho(left, right, bottom, top_, nearVal, farVal));
};

const GL_STACK_UNDERFLOW = 1284;

var _emscripten_glPopMatrix = () => {
  if (GLImmediate.matrixStack[GLImmediate.currentMatrix].length == 0) {
    GL.recordError(GL_STACK_UNDERFLOW);
    return;
  }
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrix[GLImmediate.currentMatrix] = GLImmediate.matrixStack[GLImmediate.currentMatrix].pop();
};

var _emscripten_glPushMatrix = () => {
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrixStack[GLImmediate.currentMatrix].push(GLImmediate.matrix[GLImmediate.currentMatrix].slice());
};

var _emscripten_glRotated = (angle, x, y, z) => {
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrixLib.mat4.rotate(GLImmediate.matrix[GLImmediate.currentMatrix], angle * Math.PI / 180, [ x, y, z ]);
};

var _emscripten_glScaled = (x, y, z) => {
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrixLib.mat4.scale(GLImmediate.matrix[GLImmediate.currentMatrix], [ x, y, z ]);
};

var _emscripten_glScissor = (x0, x1, x2, x3) => GLctx.scissor(x0, x1, x2, x3);

var _emscripten_glShadeModel = () => warnOnce("TODO: glShadeModel");

var _emscripten_glTexCoordPointer = (size, type, stride, pointer) => {
  GLImmediate.setClientAttribute(GL_IMMEDIATE_TEXTURE0 + GLImmediate.clientActiveTexture, size, type, stride, pointer);
};

const GL_DEPTH_COMPONENT = 6402;

var colorChannelsInGlTextureFormat = format => {
  // Micro-optimizations for size: map format to size by subtracting smallest
  // enum value (0x1902) from all values first.  Also omit the most common
  // size value (1) from the list, which is assumed by formats not on the
  // list.
  var colorChannels = {
    // [GL_DEPTH_COMPONENT - GL_DEPTH_COMPONENT]: 1,
    // [GL_ALPHA - GL_DEPTH_COMPONENT]: 1,
    5: 3,
    6: 4,
    // [GL_LUMINANCE - GL_DEPTH_COMPONENT]: 1,
    8: 2,
    29502: 3,
    29504: 4
  };
  return colorChannels[format - GL_DEPTH_COMPONENT] || 1;
};

var computeUnpackAlignedImageSize = (width, height, sizePerPixel) => {
  function roundedToNextMultipleOf(x, y) {
    return (x + y - 1) & -y;
  }
  var plainRowSize = (GL.unpackRowLength || width) * sizePerPixel;
  var alignedRowSize = roundedToNextMultipleOf(plainRowSize, GL.unpackAlignment);
  return height * alignedRowSize;
};

const GL_BYTE = 5120;

const GL_FLOAT = 5126;

const GL_INT = 5124;

const GL_UNSIGNED_BYTE = 5121;

const GL_UNSIGNED_INT = 5125;

const GL_UNSIGNED_INT_24_8 = 34042;

var heapObjectForWebGLType = type => {
  // Micro-optimization for size: Subtract lowest GL enum number (0x1400/* GL_BYTE */) from type to compare
  // smaller values for the heap, for shorter generated code size.
  // Also the type HEAPU16 is not tested for explicitly, but any unrecognized type will return out HEAPU16.
  // (since most types are HEAPU16)
  type -= GL_BYTE;
  if (type == GL_UNSIGNED_BYTE - GL_BYTE) return growMemViews(), HEAPU8;
  if (type == GL_INT - GL_BYTE) return growMemViews(), HEAP32;
  if (type == GL_FLOAT - GL_BYTE) return growMemViews(), HEAPF32;
  if (type == GL_UNSIGNED_INT - GL_BYTE || type == GL_UNSIGNED_INT_24_8 - GL_BYTE) return growMemViews(), 
  HEAPU32;
  return growMemViews(), HEAPU16;
};

var toTypedArrayIndex = (pointer, heap) => pointer >>> (31 - Math.clz32(heap.BYTES_PER_ELEMENT));

var emscriptenWebGLGetTexPixelData = (type, format, width, height, pixels) => {
  var heap = heapObjectForWebGLType(type);
  var sizePerPixel = colorChannelsInGlTextureFormat(format) * heap.BYTES_PER_ELEMENT;
  var bytes = computeUnpackAlignedImageSize(width, height, sizePerPixel);
  return heap.subarray(toTypedArrayIndex(pixels, heap), toTypedArrayIndex(pixels + bytes, heap));
};

var _emscripten_glTexImage2D = (target, level, internalFormat, width, height, border, format, type, pixels) => {
  var pixelData = pixels ? emscriptenWebGLGetTexPixelData(type, format, width, height, pixels) : null;
  GLctx.texImage2D(target, level, internalFormat, width, height, border, format, type, pixelData);
};

var _emscripten_glTexParameteri = (x0, x1, x2) => GLctx.texParameteri(x0, x1, x2);

var _emscripten_glTexSubImage2D = (target, level, xoffset, yoffset, width, height, format, type, pixels) => {
  var pixelData = pixels ? emscriptenWebGLGetTexPixelData(type, format, width, height, pixels) : null;
  GLctx.texSubImage2D(target, level, xoffset, yoffset, width, height, format, type, pixelData);
};

var _emscripten_glTranslated = (x, y, z) => {
  GLImmediate.matricesModified = true;
  GLImmediate.matrixVersion[GLImmediate.currentMatrix] = (GLImmediate.matrixVersion[GLImmediate.currentMatrix] + 1) | 0;
  GLImmediate.matrixLib.mat4.translate(GLImmediate.matrix[GLImmediate.currentMatrix], [ x, y, z ]);
};

var _emscripten_glVertexPointer = (size, type, stride, pointer) => {
  GLImmediate.setClientAttribute(GL_IMMEDIATE_VERTEX, size, type, stride, pointer);
};

var _emscripten_glViewport = (x0, x1, x2, x3) => GLctx.viewport(x0, x1, x2, x3);

var stringToUTF8OnStack = str => {
  var size = lengthBytesUTF8(str) + 1;
  var ret = stackAlloc(size);
  stringToUTF8(str, ret, size);
  return ret;
};

var getCFunc = ident => {
  var func = Module["_" + ident];
  // closure exported function
  return func;
};

var writeArrayToMemory = (array, buffer) => {
  (growMemViews(), HEAP8).set(array, buffer);
};

/**
   * @param {string|null=} returnType
   * @param {Array=} argTypes
   * @param {Array=} args
   * @param {Object=} opts
   */ var ccall = (ident, returnType, argTypes, args, opts) => {
  // For fast lookup of conversion functions
  var toC = {
    "string": str => {
      var ret = 0;
      if (str !== null && str !== undefined && str !== 0) {
        // null string
        ret = stringToUTF8OnStack(str);
      }
      return ret;
    },
    "array": arr => {
      var ret = stackAlloc(arr.length);
      writeArrayToMemory(arr, ret);
      return ret;
    }
  };
  function convertReturnValue(ret) {
    if (returnType === "string") {
      return UTF8ToString(ret);
    }
    if (returnType === "boolean") return Boolean(ret);
    return ret;
  }
  var func = getCFunc(ident);
  var cArgs = [];
  var stack = 0;
  if (args) {
    for (var i = 0; i < args.length; i++) {
      var converter = toC[argTypes[i]];
      if (converter) {
        if (!stack) stack = stackSave();
        cArgs[i] = converter(args[i]);
      } else {
        cArgs[i] = args[i];
      }
    }
  }
  var ret = func(...cArgs);
  function onDone(ret) {
    if (stack) stackRestore(stack);
    return convertReturnValue(ret);
  }
  ret = onDone(ret);
  return ret;
};

/**
   * @param {string=} returnType
   * @param {Array=} argTypes
   * @param {Object=} opts
   */ var cwrap = (ident, returnType, argTypes, opts) => {
  // When the function takes numbers and returns a number, we can just return
  // the original function
  var numericArgs = !argTypes || argTypes.every(type => type === "number" || type === "boolean");
  var numericRet = returnType !== "string";
  if (numericRet && numericArgs && !opts) {
    return getCFunc(ident);
  }
  return (...args) => ccall(ident, returnType, argTypes, args, opts);
};

var FS_createPath = (...args) => FS.createPath(...args);

var FS_unlink = (...args) => FS.unlink(...args);

var FS_createLazyFile = (...args) => FS.createLazyFile(...args);

var FS_createDevice = (...args) => FS.createDevice(...args);

var _exit = exitJS;

var _glActiveTexture = _emscripten_glActiveTexture;

var _glDisable = _emscripten_glDisable;

var _glEnable = _emscripten_glEnable;

var _glGetIntegerv = _emscripten_glGetIntegerv;

var _glGetTexEnvfv = _emscripten_glGetTexEnvfv;

var _glGetTexEnviv = _emscripten_glGetTexEnviv;

var _glTexEnvf = _emscripten_glTexEnvf;

var _glTexEnvfv = _emscripten_glTexEnvfv;

var _glTexEnvi = _emscripten_glTexEnvi;

var _glAttachShader = _emscripten_glAttachShader;

var _glBindAttribLocation = _emscripten_glBindAttribLocation;

var _glBindBuffer = _emscripten_glBindBuffer;

var _glCompileShader = _emscripten_glCompileShader;

var _glCreateShader = _emscripten_glCreateShader;

var _glDeleteProgram = _emscripten_glDeleteProgram;

var _glDetachShader = _emscripten_glDetachShader;

var _glDisableVertexAttribArray = _emscripten_glDisableVertexAttribArray;

var _glEnableVertexAttribArray = _emscripten_glEnableVertexAttribArray;

var _glGetBooleanv = _emscripten_glGetBooleanv;

var _glGetFloatv = _emscripten_glGetFloatv;

var _glGetString = _emscripten_glGetString;

var _glHint = _emscripten_glHint;

var _glIsEnabled = _emscripten_glIsEnabled;

var _glLinkProgram = _emscripten_glLinkProgram;

var _glShaderSource = _emscripten_glShaderSource;

var _glUseProgram = _emscripten_glUseProgram;

var _glVertexAttribPointer = _emscripten_glVertexAttribPointer;

var syscallGetVarargP = syscallGetVarargI;

var _glBindTexture = _emscripten_glBindTexture;

var _glBlendFunc = _emscripten_glBlendFunc;

var _glClear = _emscripten_glClear;

var _glClearColor = _emscripten_glClearColor;

var _glClearDepth = _emscripten_glClearDepth;

var _glColorPointer = _emscripten_glColorPointer;

var _glDeleteTextures = _emscripten_glDeleteTextures;

var _glDepthFunc = _emscripten_glDepthFunc;

var _glDisableClientState = _emscripten_glDisableClientState;

var _glDrawArrays = _emscripten_glDrawArrays;

var _glEnableClientState = _emscripten_glEnableClientState;

var _glFlush = _emscripten_glFlush;

var _glFrontFace = _emscripten_glFrontFace;

var _glGenTextures = _emscripten_glGenTextures;

var _glLoadIdentity = _emscripten_glLoadIdentity;

var _glMatrixMode = _emscripten_glMatrixMode;

var _glOrtho = _emscripten_glOrtho;

var _glPopMatrix = _emscripten_glPopMatrix;

var _glPushMatrix = _emscripten_glPushMatrix;

var _emscripten_glRotatef = _emscripten_glRotated;

var _glRotatef = _emscripten_glRotatef;

var _emscripten_glScalef = _emscripten_glScaled;

var _glScalef = _emscripten_glScalef;

var _glScissor = _emscripten_glScissor;

var _glShadeModel = _emscripten_glShadeModel;

var _glTexCoordPointer = _emscripten_glTexCoordPointer;

var _glTexImage2D = _emscripten_glTexImage2D;

var _glTexParameteri = _emscripten_glTexParameteri;

var _glTexSubImage2D = _emscripten_glTexSubImage2D;

var _emscripten_glTranslatef = _emscripten_glTranslated;

var _glTranslatef = _emscripten_glTranslatef;

var _glVertexPointer = _emscripten_glVertexPointer;

var _glViewport = _emscripten_glViewport;

PThread.init();

safeSetTimeout.pending = new Map;

safeSetTimeout.nextId = 1;

Module["requestAnimationFrame"] = MainLoop.requestAnimationFrame;

Module["pauseMainLoop"] = MainLoop.pause;

Module["resumeMainLoop"] = MainLoop.resume;

MainLoop.init();

// Signal GL rendering layer that processing of a new frame is about to
// start. This helps it optimize VBO double-buffering and reduce GPU stalls.
registerPreMainLoop(() => GL.newRenderingFrameStarted());

GLEmulation.init();

GLImmediate.setupFuncs();

Browser.moduleContextCreatedCallbacks.push(() => GLImmediate.init());

FS.createPreloadedFile = FS_createPreloadedFile;

FS.preloadFile = FS_preloadFile;

if (!ENVIRONMENT_IS_PTHREAD) {
  FS.staticInit();
}

// End JS library code
// include: postlibrary.js
// This file is included after the automatically-generated JS library code
// but before the wasm module is created.
{
  // With WASM_ESM_INTEGRATION this has to happen at the top level and not
  // delayed until processModuleArgs.
  initMemory();
  // Begin ATMODULES hooks
  if (Module["noExitRuntime"]) noExitRuntime = Module["noExitRuntime"];
  if (Module["print"]) out = Module["print"];
  if (Module["printErr"]) err = Module["printErr"];
  // End ATMODULES hooks
  if (Module["arguments"]) programArgs = Module["arguments"];
  if (Module["thisProgram"]) thisProgram = Module["thisProgram"];
  var preInit = Module["preInit"];
  if (preInit) {
    if (typeof preInit === "function") Module["preInit"] = preInit = [ preInit ];
    // Written as a loop so that preInit functions that themselves add more
    // preInit functions.  Is this actually needed?
    while (preInit.length > 0) {
      preInit.shift()();
    }
  }
}

// Begin runtime exports
Module["addRunDependency"] = addRunDependency;

Module["removeRunDependency"] = removeRunDependency;

Module["ccall"] = ccall;

Module["cwrap"] = cwrap;

Module["FS_preloadFile"] = FS_preloadFile;

Module["FS_unlink"] = FS_unlink;

Module["FS_createPath"] = FS_createPath;

Module["FS_createDevice"] = FS_createDevice;

Module["FS"] = FS;

Module["FS_createDataFile"] = FS_createDataFile;

Module["FS_createLazyFile"] = FS_createLazyFile;

// End runtime exports
// Begin JS library exports
// End JS library exports
// end include: postlibrary.js
// proxiedFunctionTable specifies the list of functions that can be called
// either synchronously or asynchronously from other threads in postMessage()d
// or internally queued events. This way a pthread in a Worker can synchronously
// access e.g. the DOM on the main thread.
var proxiedFunctionTable = [ exitOnMainThread, _proc_exit, _SDL_GL_SetAttribute, _SDL_GetTicks, _SDL_LockSurface, _SDL_GL_SwapBuffers, _SDL_GetError, _SDL_GetKeyName, _SDL_GetVideoInfo, _SDL_GetWindowSize, _SDL_Init, _SDL_PollEvent, _SDL_PushEvent, _SDL_SetVideoMode, _SDL_SetWindowFullscreen, _SDL_WM_SetCaption, _emscripten_set_window_title, pthreadCreateProxied, ___syscall_fcntl64, ___syscall_fstat64, ___syscall_getdents64, ___syscall_ioctl, ___syscall_lstat64, ___syscall_mkdirat, ___syscall_newfstatat, ___syscall_openat, ___syscall_renameat, ___syscall_rmdir, ___syscall_stat64, ___syscall_unlinkat, _environ_get, _environ_sizes_get, _fd_close, _fd_read, _fd_seek, _fd_write ];

var ASM_CONSTS = {
  181512: () => (typeof WagicNet !== "undefined" && WagicNet.role && WagicNet.role()) ? 1 : 0,
  181596: () => (typeof WagicNet !== "undefined" && WagicNet.role && WagicNet.role() === "host") ? 1 : 0,
  181689: () => (typeof WagicNet !== "undefined" && WagicNet.role && WagicNet.role() === "host") ? 1 : 0,
  181782: () => (typeof WagicNet !== "undefined" && WagicNet.role && WagicNet.role()) ? 1 : 0,
  181866: () => (typeof WagicNet !== "undefined" && WagicNet.role && WagicNet.role()) ? 1 : 0
};

function wn_state() {
  return (typeof WagicNet !== "undefined" && WagicNet.state && WagicNet.state()) ? 1 : 0;
}

function wn_is_host() {
  return (typeof WagicNet !== "undefined" && WagicNet.role && WagicNet.role() === "host") ? 1 : 0;
}

function wn_send(p, n) {
  WagicNet.send((growMemViews(), HEAPU8).slice(p, p + n));
}

function wn_recv(p, max) {
  if (typeof WagicNet === "undefined") return 0;
  if (!Module._wnPend || !Module._wnPend.length) {
    Module._wnPend = WagicNet.recv();
  }
  var b = Module._wnPend;
  if (!b || !b.length) return 0;
  var n = Math.min(max, b.length);
  (growMemViews(), HEAPU8).set(b.subarray(0, n), p);
  Module._wnPend = b.subarray(n);
  return n;
}

// Imports from the Wasm binary.
var _free, _malloc, _main, _calloc, __emscripten_tls_init, _pthread_self, _memcpy, __emscripten_thread_init, ___set_thread_state, __emscripten_thread_crashed, __emscripten_run_js_on_main_thread_done, __emscripten_run_js_on_main_thread, _realloc, __emscripten_thread_free_data, __emscripten_thread_exit, __emscripten_check_mailbox, _setThrew, _emscripten_stack_set_limits, __emscripten_stack_restore, __emscripten_stack_alloc, _emscripten_stack_get_current, __indirect_function_table, wasmTable;

function assignWasmExports(wasmExports) {
  _free = wasmExports["free"];
  _malloc = wasmExports["malloc"];
  _main = Module["_main"] = wasmExports["__main_argc_argv"];
  _calloc = wasmExports["calloc"];
  __emscripten_tls_init = wasmExports["_emscripten_tls_init"];
  _pthread_self = wasmExports["pthread_self"];
  _memcpy = wasmExports["memcpy"];
  __emscripten_thread_init = wasmExports["_emscripten_thread_init"];
  ___set_thread_state = wasmExports["__set_thread_state"];
  __emscripten_thread_crashed = wasmExports["_emscripten_thread_crashed"];
  __emscripten_run_js_on_main_thread_done = wasmExports["_emscripten_run_js_on_main_thread_done"];
  __emscripten_run_js_on_main_thread = wasmExports["_emscripten_run_js_on_main_thread"];
  _realloc = wasmExports["realloc"];
  __emscripten_thread_free_data = wasmExports["_emscripten_thread_free_data"];
  __emscripten_thread_exit = wasmExports["_emscripten_thread_exit"];
  __emscripten_check_mailbox = wasmExports["_emscripten_check_mailbox"];
  _setThrew = wasmExports["setThrew"];
  _emscripten_stack_set_limits = wasmExports["emscripten_stack_set_limits"];
  __emscripten_stack_restore = wasmExports["_emscripten_stack_restore"];
  __emscripten_stack_alloc = wasmExports["_emscripten_stack_alloc"];
  _emscripten_stack_get_current = wasmExports["emscripten_stack_get_current"];
  __indirect_function_table = wasmTable = wasmExports["__indirect_function_table"];
}

var wasmImports;

function assignWasmImports() {
  wasmImports = {
    /** @export */ SDL_GL_SetAttribute: _SDL_GL_SetAttribute,
    /** @export */ SDL_GL_SwapBuffers: _SDL_GL_SwapBuffers,
    /** @export */ SDL_GetCurrentDisplayMode: _SDL_GetCurrentDisplayMode,
    /** @export */ SDL_GetError: _SDL_GetError,
    /** @export */ SDL_GetKeyName: _SDL_GetKeyName,
    /** @export */ SDL_GetTicks: _SDL_GetTicks,
    /** @export */ SDL_GetVideoInfo: _SDL_GetVideoInfo,
    /** @export */ SDL_GetWindowFromID: _SDL_GetWindowFromID,
    /** @export */ SDL_GetWindowSize: _SDL_GetWindowSize,
    /** @export */ SDL_Init: _SDL_Init,
    /** @export */ SDL_PollEvent: _SDL_PollEvent,
    /** @export */ SDL_PushEvent: _SDL_PushEvent,
    /** @export */ SDL_SetVideoMode: _SDL_SetVideoMode,
    /** @export */ SDL_SetWindowFullscreen: _SDL_SetWindowFullscreen,
    /** @export */ SDL_SetWindowPosition: _SDL_SetWindowPosition,
    /** @export */ SDL_SetWindowSize: _SDL_SetWindowSize,
    /** @export */ SDL_WM_SetCaption: _SDL_WM_SetCaption,
    /** @export */ __assert_fail: ___assert_fail,
    /** @export */ __cxa_throw: ___cxa_throw,
    /** @export */ __pthread_create_js: ___pthread_create_js,
    /** @export */ __syscall_fcntl64: ___syscall_fcntl64,
    /** @export */ __syscall_fstat64: ___syscall_fstat64,
    /** @export */ __syscall_getdents64: ___syscall_getdents64,
    /** @export */ __syscall_ioctl: ___syscall_ioctl,
    /** @export */ __syscall_lstat64: ___syscall_lstat64,
    /** @export */ __syscall_mkdirat: ___syscall_mkdirat,
    /** @export */ __syscall_newfstatat: ___syscall_newfstatat,
    /** @export */ __syscall_openat: ___syscall_openat,
    /** @export */ __syscall_renameat: ___syscall_renameat,
    /** @export */ __syscall_rmdir: ___syscall_rmdir,
    /** @export */ __syscall_stat64: ___syscall_stat64,
    /** @export */ __syscall_unlinkat: ___syscall_unlinkat,
    /** @export */ _abort_js: __abort_js,
    /** @export */ _emscripten_init_main_thread_js: __emscripten_init_main_thread_js,
    /** @export */ _emscripten_notify_mailbox_postmessage: __emscripten_notify_mailbox_postmessage,
    /** @export */ _emscripten_receive_on_main_thread_js: __emscripten_receive_on_main_thread_js,
    /** @export */ _emscripten_thread_cleanup: __emscripten_thread_cleanup,
    /** @export */ _emscripten_thread_mailbox_await: __emscripten_thread_mailbox_await,
    /** @export */ _emscripten_thread_set_strongref: __emscripten_thread_set_strongref,
    /** @export */ _emscripten_throw_longjmp: __emscripten_throw_longjmp,
    /** @export */ _localtime_js: __localtime_js,
    /** @export */ _mktime_js: __mktime_js,
    /** @export */ _tzset_js: __tzset_js,
    /** @export */ clock_time_get: _clock_time_get,
    /** @export */ emscripten_asm_const_int: _emscripten_asm_const_int,
    /** @export */ emscripten_check_blocking_allowed: _emscripten_check_blocking_allowed,
    /** @export */ emscripten_date_now: _emscripten_date_now,
    /** @export */ emscripten_exit_with_live_runtime: _emscripten_exit_with_live_runtime,
    /** @export */ emscripten_get_now: _emscripten_get_now,
    /** @export */ emscripten_resize_heap: _emscripten_resize_heap,
    /** @export */ emscripten_set_main_loop_arg: _emscripten_set_main_loop_arg,
    /** @export */ environ_get: _environ_get,
    /** @export */ environ_sizes_get: _environ_sizes_get,
    /** @export */ exit: _exit,
    /** @export */ fd_close: _fd_close,
    /** @export */ fd_read: _fd_read,
    /** @export */ fd_seek: _fd_seek,
    /** @export */ fd_write: _fd_write,
    /** @export */ glBindTexture: _glBindTexture,
    /** @export */ glBlendFunc: _glBlendFunc,
    /** @export */ glClear: _glClear,
    /** @export */ glClearColor: _glClearColor,
    /** @export */ glClearDepth: _glClearDepth,
    /** @export */ glColorPointer: _glColorPointer,
    /** @export */ glDeleteTextures: _glDeleteTextures,
    /** @export */ glDepthFunc: _glDepthFunc,
    /** @export */ glDisable: _glDisable,
    /** @export */ glDisableClientState: _glDisableClientState,
    /** @export */ glDrawArrays: _glDrawArrays,
    /** @export */ glEnable: _glEnable,
    /** @export */ glEnableClientState: _glEnableClientState,
    /** @export */ glFlush: _glFlush,
    /** @export */ glFrontFace: _glFrontFace,
    /** @export */ glGenTextures: _glGenTextures,
    /** @export */ glHint: _glHint,
    /** @export */ glLoadIdentity: _glLoadIdentity,
    /** @export */ glMatrixMode: _glMatrixMode,
    /** @export */ glOrtho: _glOrtho,
    /** @export */ glPopMatrix: _glPopMatrix,
    /** @export */ glPushMatrix: _glPushMatrix,
    /** @export */ glRotatef: _glRotatef,
    /** @export */ glScalef: _glScalef,
    /** @export */ glScissor: _glScissor,
    /** @export */ glShadeModel: _glShadeModel,
    /** @export */ glTexCoordPointer: _glTexCoordPointer,
    /** @export */ glTexImage2D: _glTexImage2D,
    /** @export */ glTexParameteri: _glTexParameteri,
    /** @export */ glTexSubImage2D: _glTexSubImage2D,
    /** @export */ glTranslatef: _glTranslatef,
    /** @export */ glVertexPointer: _glVertexPointer,
    /** @export */ glViewport: _glViewport,
    /** @export */ invoke_iii,
    /** @export */ invoke_vii,
    /** @export */ invoke_viiii,
    /** @export */ memory: wasmMemory,
    /** @export */ wn_recv,
    /** @export */ wn_send,
    /** @export */ wn_state
  };
}

function invoke_viiii(index, a1, a2, a3, a4) {
  var sp = stackSave();
  try {
    getWasmTableEntry(index)(a1, a2, a3, a4);
  } catch (e) {
    stackRestore(sp);
    if (!(e instanceof EmscriptenEH)) throw e;
    _setThrew(1, 0);
  }
}

function invoke_iii(index, a1, a2) {
  var sp = stackSave();
  try {
    return getWasmTableEntry(index)(a1, a2);
  } catch (e) {
    stackRestore(sp);
    if (!(e instanceof EmscriptenEH)) throw e;
    _setThrew(1, 0);
  }
}

function invoke_vii(index, a1, a2) {
  var sp = stackSave();
  try {
    getWasmTableEntry(index)(a1, a2);
  } catch (e) {
    stackRestore(sp);
    if (!(e instanceof EmscriptenEH)) throw e;
    _setThrew(1, 0);
  }
}

// include: postamble.js
// === Auto-generated postamble setup entry stuff ===
// include: runtime_pthread.js
// Pthread Web Worker handling code.
// This code runs only on pthread web workers and handles pthread setup
// and communication with the main thread via postMessage.
var startWorker;

if (ENVIRONMENT_IS_PTHREAD) {
  // Thread-local guard variable for one-time init of the JS state
  var initializedJS = false;
  // Turn unhandled rejected promises into errors so that the main thread will be
  // notified about them.
  self.onunhandledrejection = e => {
    throw e.reason || e;
  };
  function handleMessage(e) {
    try {
      var msgData = e.data;
      //dbg('msgData: ' + Object.keys(msgData));
      var cmd = msgData.cmd;
      if (cmd == CMD_LOAD) {
        // Preload command that is called once per worker to parse and load the Emscripten code.
        // Until we initialize the runtime, queue up any further incoming messages.
        let messageQueue = [];
        self.onmessage = e => messageQueue.push(e);
        // And add a callback for when the runtime is initialized.
        startWorker = () => {
          // Notify the main thread that this thread has loaded.
          postMessage({
            cmd: CMD_LOADED
          });
          // Process any messages that were queued before the thread was ready.
          for (let msg of messageQueue) {
            handleMessage(msg);
          }
          // Restore the real message handler.
          self.onmessage = handleMessage;
        };
        // Use `const` here to ensure that the variable is scoped only to
        // that iteration, allowing safe reference from a closure.
        for (const handler of msgData.handlers) {
          // If the main module has a handler for a certain event, but no
          // handler exists on the pthread worker, then proxy that handler
          // back to the main thread.
          if (!Module[handler] || Module[handler].proxy) {
            Module[handler] = (...args) => {
              postMessage({
                cmd: CMD_CALL_HANDLER,
                handler,
                args
              });
            };
            // Rebind the out / err handlers if needed
            if (handler == "print") out = Module[handler];
            if (handler == "printErr") err = Module[handler];
          }
        }
        wasmMemory = msgData.wasmMemory;
        updateMemoryViews();
        wasmModule = msgData.wasmModule;
        createWasm();
        run();
        startWorker();
      } else if (cmd == CMD_RUN) {
        // Call inside JS module to set up the stack frame for this pthread in JS module scope.
        // This needs to be the first thing that we do, as we cannot call to any C/C++ functions
        // until the thread stack is initialized.
        establishStackSpace(msgData.pthread_ptr);
        // Pass the thread address to wasm to store it for fast access.
        __emscripten_thread_init(msgData.pthread_ptr, /*is_main=*/ 0, /*is_runtime=*/ 0, /*can_block=*/ 1, 0, 0);
        PThread.threadInitTLS();
        // Await mailbox notifications with `Atomics.waitAsync` so we can start
        // using the fast `Atomics.notify` notification path.
        __emscripten_thread_mailbox_await(msgData.pthread_ptr);
        if (!initializedJS) {
          initializedJS = true;
        }
        try {
          invokeEntryPoint(msgData.start_routine, msgData.arg);
        } catch (ex) {
          if (ex != "unwind") {
            // The pthread "crashed".  Do not call `_emscripten_thread_exit` (which
            // would make this thread joinable).  Instead, re-throw the exception
            // and let the top level handler propagate it back to the main thread.
            throw ex;
          }
        }
      } else if (cmd == CMD_CHECK_MAILBOX) {
        if (initializedJS) {
          checkMailbox();
        }
      } else if (cmd) {
        // The received message looks like something that should be handled by this message
        // handler, (since there is a cmd field present), but is not one of the
        // recognized commands:
        err(`worker: received unknown command ${cmd}`);
        err(msgData);
      }
    } catch (ex) {
      if (runtimeInitialized) __emscripten_thread_crashed();
      throw ex;
    }
  }
  self.onmessage = handleMessage;
}

// ENVIRONMENT_IS_PTHREAD
// end include: runtime_pthread.js
function callMain(args = []) {
  var entryFunction = _main;
  args.unshift(thisProgram);
  var argc = args.length;
  var argv = stackAlloc((argc + 1) * 4);
  var argv_ptr = argv;
  for (var arg of args) {
    (growMemViews(), HEAPU32)[((argv_ptr) >> 2)] = stringToUTF8OnStack(arg);
    argv_ptr += 4;
  }
  (growMemViews(), HEAPU32)[((argv_ptr) >> 2)] = 0;
  try {
    var ret = entryFunction(argc, argv);
    // if we're not running an evented main loop, it's time to exit
    exitJS(ret, /* implicit = */ true);
    return ret;
  } catch (e) {
    return handleException(e);
  }
}

async function run(args = programArgs) {
  if ((ENVIRONMENT_IS_PTHREAD)) {
    initRuntime();
    return;
  }
  preRun();
  if (runDependencies) {
    await resolveRunDependencies();
  }
  var setStatus = Module["setStatus"];
  if (setStatus) {
    setStatus("Running...");
    // Yield to the event loop to allow the browser to paint "Running..."
    await new Promise(resolve => setTimeout(resolve, 1));
    // Then we want to clear the status text, but only after the rest of this function runs.
    setTimeout(setStatus, 1, "");
  }
  if (ABORT) return;
  initRuntime();
  // No ATMAINS hooks
  Module["onRuntimeInitialized"]?.();
  var noInitialRun = Module["noInitialRun"] || false;
  if (!noInitialRun) callMain(args);
  postRun();
}

var wasmExports;

if ((!(ENVIRONMENT_IS_PTHREAD))) {
  // Call createWasm on startup if we are the main thread.
  // Worker threads call this once they receive the module via postMessage
  // With async instantation wasmExports is assigned asynchronously when the
  // instance is received.
  createWasm().then(() => run());
}
