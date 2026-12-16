import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isEmailAllowed, parseAllowedEmails } from "./allowlist";

describe("liste blanche d'e-mails (ALLOWED_EMAILS)", () => {
  it("autorise l'e-mail configuré sans sensibilité à la casse ni aux espaces", () => {
    assert.equal(isEmailAllowed("mahelpav@gmail.com", "mahelpav@gmail.com"), true);
    assert.equal(isEmailAllowed("  MahelPav@GMAIL.com ", "mahelpav@gmail.com"), true);
  });

  it("refuse tout autre e-mail ou valeur vide", () => {
    assert.equal(isEmailAllowed("autre@gmail.com", "mahelpav@gmail.com"), false);
    assert.equal(isEmailAllowed("", "mahelpav@gmail.com"), false);
    assert.equal(isEmailAllowed(null, "mahelpav@gmail.com"), false);
    assert.equal(isEmailAllowed(undefined, "mahelpav@gmail.com"), false);
    assert.equal(isEmailAllowed("mahelpav@gmail.com", ""), false);
  });

  it("accepte plusieurs e-mails séparés par des virgules", () => {
    const raw = " mahelpav@gmail.com , dev@example.com , ";
    assert.deepEqual([...parseAllowedEmails(raw)], ["mahelpav@gmail.com", "dev@example.com"]);
    assert.equal(isEmailAllowed("DEV@example.com", raw), true);
    assert.equal(isEmailAllowed("intrus@example.com", raw), false);
  });
});
