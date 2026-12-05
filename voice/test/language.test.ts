import { test } from "node:test";
import assert from "node:assert/strict";
import { chatLanguage, languageOf } from "../language.ts";

test("languageOf knows Hungarian with and without accents, and English", () => {
  assert.equal(languageOf("Szia, mennyit fizetek most a Yettelnek?"), "Hungarian");
  assert.equal(languageOf("Köszönöm, ez jó lesz így"), "Hungarian");
  assert.equal(languageOf("szia, nem tudom hogy mennyi most a szamla"), "Hungarian");
  assert.equal(languageOf("Can you call them for me, please?"), "English");
});

test("languageOf says nothing for short or unclear text", () => {
  for (const t of ["ok", "9990", "+1 202 555 0100", "Yettel", "", "ok thanks"]) assert.equal(languageOf(t), null, t);
  assert.equal(languageOf("Yettel 9990 HUF"), null);
  assert.equal(languageOf("yes igen"), null); // mixed, one word each
});

test("chatLanguage: the setting, then the last message, then the country of the number", () => {
  assert.equal(chatLanguage("360000000000", "English", "Hungarian"), "English");
  assert.equal(chatLanguage("440000000000", "Hungarian"), "Hungarian");
  assert.equal(chatLanguage("360000000000", "auto", "English"), "English");
  assert.equal(chatLanguage("360000000000", "auto"), "Hungarian");
  assert.equal(chatLanguage("440000000000"), "English");
  assert.equal(chatLanguage("012345678901234"), "English"); // a website account
});
