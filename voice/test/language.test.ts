import { test } from "node:test";
import assert from "node:assert/strict";
import { askedLanguage, chatLanguage, languageOf } from "../language.ts";

test("languageOf knows Hungarian with and without accents, and English", () => {
  assert.equal(languageOf("Szia, mennyit fizetek most a Yettelnek?"), "Hungarian");
  assert.equal(languageOf("Köszönöm, ez jó lesz így"), "Hungarian");
  assert.equal(languageOf("szia, nem tudom hogy mennyi most a szamla"), "Hungarian");
  assert.equal(languageOf("Can you call them for me, please?"), "English");
});

test("languageOf says nothing for short or unclear text", () => {
  for (const t of ["ok", "9990", "+1 202 555 0100", "Yettel", "", "Pariti"]) assert.equal(languageOf(t), null, t);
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

test("one clear word is enough: hello, hi, thanks, english; szia, igen, köszönöm, magyarul", () => {
  for (const t of ["Hello?", "Hello", "Hi", "hey", "thanks", "ok thanks", "please", "English?", "Hi Pariti, my contract is ending."]) assert.equal(languageOf(t), "English", t);
  for (const t of ["Szia", "igen", "Köszönöm!", "magyarul"]) assert.equal(languageOf(t), "Hungarian", t);
  assert.equal(languageOf("hi szia"), null, "mixed");
});

test("a request for a language wins over everything in the message", () => {
  for (const t of ["English?", "in English", "English please", "angolul", "Kérlek, angolul írj"]) assert.equal(askedLanguage(t), "English", t);
  for (const t of ["magyarul", "Hungarian?", "in Hungarian", "Can you write magyarul?"]) assert.equal(askedLanguage(t), "Hungarian", t);
  assert.equal(languageOf("Kérlek, angolul írj"), "English");
  assert.equal(languageOf("Please write in Hungarian"), "Hungarian");
  assert.equal(askedLanguage("hello"), null);
});
