import { loadRoutines, sanitizeRoutines, saveRoutines } from "./lib/routines.js";
import { ALL_PRESET_TOOLS, CATEGORY_OPTIONS, DEFAULT_TOOLS, PRESET_PACKS } from "./data/presets.js";
import { showConfirmDialog, showPromptDialog } from "./lib/confirm-dialog.js";
import { ICON_OPTIONS } from "./lib/icons.js";
import { renderNav } from "./lib/nav.js";
import {
  createFallbackMetadataMap,
  filterHistoryForTools,
  getNextPinRank,
  getToolSignature,
  hydrateTools,
  isValidLaunchTarget,
  normalizePinRanks,
  sanitizeLaunchHistory,
  sanitizeTool,
} from "./lib/tool-model.js";
import {
  loadCustomCategories,
  loadLaunchHistory,
  loadNotes,
  loadStoredTools,
  saveCustomCategories,
  saveLaunchHistorySynced,
  saveNotesSynced,
  saveStoredToolsSynced,
} from "./lib/storage.js";

const EXPORT_VERSION = 2;
const fallbackMetadataBySignature = createFallbackMetadataMap(ALL_PRESET_TOOLS);

const tools = normalizePinRanks(
  loadStoredTools((value) => hydrateTools(value, fallbackMetadataBySignature), DEFAULT_TOOLS)
);

const state = {
  tools,
  launchHistory: filterHistoryForTools(loadLaunchHistory(sanitizeLaunchHistory), tools),
};

const elements = {
  toolForm: document.querySelector("#toolForm"),
  toolId: document.querySelector("#toolId"),
  name: document.querySelector("#name"),
  url: document.querySelector("#url"),
  categorySelect: document.querySelector("#categorySelect"),
  customCategoryWrap: document.querySelector("#customCategoryWrap"),
  customCategory: document.querySelector("#customCategory"),
  description: document.querySelector("#description"),
  accent: document.querySelector("#accent"),
  iconKey: document.querySelector("#iconKey"),
  iconUrlWrap: document.querySelector("#iconUrlWrap"),
  iconUrl: document.querySelector("#iconUrl"),
  shortcutLabel: document.querySelector("#shortcutLabel"),
  openMode: document.querySelector("#openMode"),
  pinned: document.querySelector("#pinned"),
  showInHero: document.querySelector("#showInHero"),
  showInSpotlight: document.querySelector("#showInSpotlight"),
  formMessage: document.querySelector("#formMessage"),
  cancelEditButton: document.querySelector("#cancelEditButton"),
  resetDefaultsButton: document.querySelector("#resetDefaultsButton"),
  exportButton: document.querySelector("#exportButton"),
  importButton: document.querySelector("#importButton"),
  importFileInput: document.querySelector("#importFileInput"),
};

initialize();

function initialize() {
  renderNav("registry");
  elements.toolForm.addEventListener("submit", handleSubmit);
  elements.cancelEditButton.addEventListener("click", () => resetForm());
  elements.resetDefaultsButton.addEventListener("click", () => applyPreset("full-command", true));
  elements.exportButton.addEventListener("click", exportBackup);
  elements.importButton.addEventListener("click", () => elements.importFileInput.click());
  elements.importFileInput.addEventListener("change", handleImport);
  elements.categorySelect.addEventListener("change", handleCategoryChange);
  elements.iconKey.addEventListener("change", syncIconUrlVisibility);

  renderIconOptions();
  renderCategoryOptions();
  syncIconUrlVisibility();
  resetForm();
  loadEditFromUrl();
}

function loadEditFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const editId = params.get("edit");
  if (editId) {
    const tool = state.tools.find((t) => t.id === editId);
    if (tool) beginEdit(tool);
  }
}

function beginEdit(tool) {
  elements.toolId.value = tool.id;
  elements.name.value = tool.name;
  elements.url.value = tool.url;
  setCategoryValue(tool.category);
  elements.description.value = tool.description;
  elements.accent.value = tool.accent;
  elements.iconKey.value = tool.iconKey;
  elements.iconUrl.value = tool.iconUrl ?? "";
  syncIconUrlVisibility();
  elements.shortcutLabel.value = tool.shortcutLabel;
  elements.openMode.value = tool.openMode;
  elements.pinned.checked = tool.pinned;
  elements.showInHero.checked = tool.surfaces.includes("hero");
  elements.showInSpotlight.checked = tool.surfaces.includes("spotlight");
  elements.cancelEditButton.hidden = false;
  setFormMessage(`Editing ${tool.name}.`, "info");
  elements.name.focus();
}

function handleSubmit(event) {
  event.preventDefault();
  clearFormMessage();

  const existingTool = state.tools.find((entry) => entry.id === elements.toolId.value);
  const resolvedCategory = getResolvedCategory();
  const draft = sanitizeTool(
    {
      id: elements.toolId.value || crypto.randomUUID(),
      name: elements.name.value,
      url: elements.url.value,
      category: resolvedCategory,
      description: elements.description.value,
      accent: elements.accent.value,
      iconKey: elements.iconKey.value,
      iconUrl: elements.iconKey.value === "custom" ? elements.iconUrl.value : undefined,
      shortcutLabel: elements.shortcutLabel.value,
      openMode: elements.openMode.value,
      pinned: elements.pinned.checked,
      pinRank: existingTool?.pinRank,
      surfaces: getSelectedSurfaces(),
    },
    existingTool
  );

  if (!draft) {
    setFormMessage("Fill out all required fields before saving the tool.", "error");
    return;
  }

  if (!isValidLaunchTarget(draft.url)) {
    setFormMessage("Use a valid URL, local path, network path, or app protocol.", "error");
    return;
  }

  const duplicate = state.tools.find(
    (tool) => tool.id !== draft.id && getToolSignature(tool) === getToolSignature(draft)
  );
  if (duplicate) {
    setFormMessage("That tool already exists in your command deck.", "error");
    return;
  }

  if (draft.pinned && !Number.isFinite(draft.pinRank)) {
    draft.pinRank = getNextPinRank(state.tools);
  }

  const existingIndex = state.tools.findIndex((entry) => entry.id === draft.id);
  if (existingIndex >= 0) {
    state.tools[existingIndex] = draft;
  } else {
    state.tools.unshift(draft);
  }

  commitTools();
  resetForm({ preserveMessage: true });
  setFormMessage(`${draft.name} saved.`, "success");
}

function resetForm(options = {}) {
  const { preserveMessage = false } = options;

  elements.toolForm.reset();
  elements.toolId.value = "";
  elements.accent.value = "amber";
  elements.iconKey.value = "auto";
  elements.iconUrl.value = "";
  syncIconUrlVisibility();
  elements.openMode.value = "new-tab";
  elements.pinned.checked = false;
  elements.showInHero.checked = false;
  elements.showInSpotlight.checked = false;
  elements.shortcutLabel.value = "";
  elements.customCategory.value = "";
  elements.categorySelect.value = "";
  syncCategoryVisibility();
  elements.cancelEditButton.hidden = true;

  if (!preserveMessage) clearFormMessage();
}

function getResolvedCategory() {
  const v = elements.categorySelect.value;
  if (v === "custom") return elements.customCategory.value?.trim() ?? "";
  if (v === "__add__" || !v) return "";
  return v;
}

function getSelectedSurfaces() {
  return [
    elements.showInHero.checked ? "hero" : null,
    elements.showInSpotlight.checked ? "spotlight" : null,
  ].filter(Boolean);
}

function setCategoryValue(category) {
  renderCategoryOptions(category);

  const knownCategories = new Set([
    ...CATEGORY_OPTIONS,
    ...state.tools.map((tool) => tool.category),
  ]);

  if (knownCategories.has(category)) {
    elements.categorySelect.value = category;
    elements.customCategory.value = "";
  } else {
    elements.categorySelect.value = "custom";
    elements.customCategory.value = category;
  }

  syncCategoryVisibility();
}

function syncCategoryVisibility() {
  const isCustom = elements.categorySelect.value === "custom";
  elements.customCategoryWrap.hidden = !isCustom;
  elements.customCategory.toggleAttribute("required", isCustom);
}

function syncIconUrlVisibility() {
  const isCustom = elements.iconKey.value === "custom";
  elements.iconUrlWrap.hidden = !isCustom;
}

function renderCategoryOptions(currentCategory = elements.categorySelect.value) {
  const customCategories = loadCustomCategories();
  const categories = [
    ...new Set([
      ...CATEGORY_OPTIONS,
      ...customCategories,
      ...state.tools.map((tool) => tool.category),
    ].filter(Boolean)),
  ].sort();

  elements.categorySelect.innerHTML = "";

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose a category";
  elements.categorySelect.appendChild(placeholder);

  categories.forEach((category) => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    elements.categorySelect.appendChild(option);
  });

  const customOption = document.createElement("option");
  customOption.value = "custom";
  customOption.textContent = "Custom category";
  elements.categorySelect.appendChild(customOption);

  const addCategoryOption = document.createElement("option");
  addCategoryOption.value = "__add__";
  addCategoryOption.textContent = "+ Add category";
  elements.categorySelect.appendChild(addCategoryOption);

  elements.categorySelect.value = currentCategory || "";
}

async function handleCategoryChange() {
  if (elements.categorySelect.value === "__add__") {
    const name = await showPromptDialog({
      title: "New category",
      message: "Enter a name for the new category.",
      placeholder: "Category name",
      confirmLabel: "Add",
    });
    if (name && name.trim()) {
      const trimmed = name.trim();
      const customCategories = loadCustomCategories();
      if (!customCategories.includes(trimmed)) {
        saveCustomCategories([...customCategories, trimmed]);
        renderCategoryOptions(trimmed);
        setFormMessage(`Category "${trimmed}" added.`, "info");
      } else {
        renderCategoryOptions(trimmed);
      }
    } else {
      elements.categorySelect.value = "";
    }
  } else {
    syncCategoryVisibility();
  }
}

function renderIconOptions() {
  elements.iconKey.innerHTML = "";
  ICON_OPTIONS.forEach((option) => {
    const optionElement = document.createElement("option");
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    elements.iconKey.appendChild(optionElement);
  });
}

async function applyPreset(presetId, isRestore = false) {
  const preset = PRESET_PACKS.find((entry) => entry.id === presetId);
  if (!preset) return;

  const message = isRestore
    ? "This will restore the full starter deck and replace your current tools."
    : `This will replace your current tools with the ${preset.title} preset.`;
  const confirmed = await showConfirmDialog({
    title: isRestore ? "Restore starter deck?" : `Apply ${preset.title}?`,
    message,
    confirmLabel: isRestore ? "Restore" : "Apply preset",
    destructive: true,
  });
  if (!confirmed) return;

  state.tools = normalizePinRanks(structuredClone(preset.tools));
  state.launchHistory = [];
  commitTools();
  saveLaunchHistorySynced(state.launchHistory);
  resetForm({ preserveMessage: true });
  setFormMessage(`${preset.title} applied. Notes were kept.`, "success");
  window.location.href = "index.html";
}

function commitTools() {
  state.tools = normalizePinRanks(state.tools);
  saveStoredToolsSynced(state.tools);
  renderCategoryOptions(getResolvedCategory());
}

function exportBackup() {
  const payload = {
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    tools: state.tools,
    notes: loadNotes(),
    launchHistory: state.launchHistory,
    routines: loadRoutines(),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);

  link.href = objectUrl;
  link.download = `central-command-backup-${stamp}.json`;
  link.click();

  setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  setFormMessage("Backup exported.", "success");
}

const MAX_IMPORT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_IMPORT_TOOLS = 500;

async function handleImport(event) {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;

  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    setFormMessage(`File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max is 5 MB.`, "error");
    return;
  }

  try {
    const text = await file.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error("Invalid JSON. The file could not be parsed.");
    }

    if (payload === null || typeof payload !== "object") {
      throw new Error("Unexpected format. Expected a JSON object or array.");
    }

    const rawTools = Array.isArray(payload) ? payload : payload?.tools;
    if (!Array.isArray(rawTools)) {
      throw new Error("No tools array found in the backup file.");
    }

    if (rawTools.length > MAX_IMPORT_TOOLS) {
      throw new Error(`Too many tools (${rawTools.length}). Max is ${MAX_IMPORT_TOOLS}.`);
    }

    const importedTools = hydrateTools(rawTools, fallbackMetadataBySignature);

    if (importedTools.length === 0) {
      throw new Error("No valid tools were found in that backup.");
    }

    state.tools = importedTools;
    state.launchHistory = filterHistoryForTools(
      sanitizeLaunchHistory(payload?.launchHistory),
      state.tools
    );

    saveStoredToolsSynced(state.tools);
    saveLaunchHistorySynced(state.launchHistory);

    if (typeof payload?.notes === "string") {
      saveNotesSynced(payload.notes);
    }
    if (Array.isArray(payload?.routines)) saveRoutines(sanitizeRoutines(payload.routines));

    renderCategoryOptions();
    resetForm({ preserveMessage: true });
    setFormMessage(`Imported ${importedTools.length} tools from ${file.name}.`, "success");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not import that backup.";
    setFormMessage(message, "error");
  }
}

function setFormMessage(message, tone = "info") {
  elements.formMessage.textContent = message;
  elements.formMessage.className = `form-message is-${tone}`;
}

function clearFormMessage() {
  elements.formMessage.textContent = "";
  elements.formMessage.className = "form-message";
}
