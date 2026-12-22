"use strict";
const REPO_URL = "https://github.com/phil-bot/der-plan";
// Der Zugang ist der Magic-Link (.../<Code>) in der Adresszeile. Er bleibt dort stehen.
// Der Server kennt keine Liste von Veranstaltungen. Merken kann sich nur dieser Browser (js/ui/verlauf.js).
// Beide Formen gelten: .../<Code> (neu) und .../?t=<Code> (bisher)
const PATH_CODE = (location.pathname.match(/\/([A-Za-z0-9_-]{20,})$/) || [])[1];
const TOKEN = new URLSearchParams(location.search).get("t") || PATH_CODE || "";
const BASE_PATH = PATH_CODE
  ? location.pathname.slice(0, -PATH_CODE.length)
  : location.pathname;
let ROLE = "";
let EVENT = null;
let current = "kosten";
let editingRecipe = null; // null, "new" oder Rezept-ID
let editingWish = null; // Wunsch im Bearbeiten-Modus
let editingPart = null; // Teilnehmer im Bearbeiten-Modus
let catFormOpen = false; // Formular "Neue Kategorie" offen
let listFormOpen = false; // Formular "Neue Liste" offen
let editingList = null; // Liste im Umbenennen-Modus
let activeList = null; // gewählte Liste (Unterreiter)
const openShopLines = new Set(); // aufgeklappte Sammelzeilen der Einkaufsliste
let activeShop = null; // gewählte Abteilung der Einkaufsliste (null = Alle)
let editingShop = null; // Artikel im Bearbeiten-Modus (Einkauf und Essen)
let packPerson = null; // Filter "Wer bringt es mit?": "p:<id>" oder "g:<Gruppe>"

const TABS = [
  ["kosten", "Kosten"],
  ["einkauf", "Einkauf"],
  ["essen", "Essen"],
  ["wuensche", "Listen"],
  ["anwesenheit", "Personen"],
  ["zimmer", "Zimmer"],
  ["fahrten", "Fahrten"],
  ["einstellungen", "Einstellungen"],
];
const SLOTS = [
  ["morgens", "Morgens"],
  ["mittags", "Mittags"],
  ["kuchen", "Kuchen"],
  ["abends", "Abends"],
];
const MODES = [
  ["none", "Alle Ausgewählten teilen gleich"],
  ["presence_days", "Nach Anwesenheitstagen"],
];
const slotName = (k) => (SLOTS.find(([v]) => v === k) || [k, k])[1];
const modeName = (k) => (MODES.find(([v]) => v === k) || [k, k])[1];
