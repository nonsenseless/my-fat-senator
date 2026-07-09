import "@testing-library/cypress/add-commands";
import { registerCommands } from "./commands";

registerCommands();

Cypress.on("uncaught:exception", (err) => {
  // Cypress and React Hydrating the document don't get along
  // for some unknown reason. Hopefully we figure out why eventually
  // so we can remove this.
  if (
    /hydrat/i.test(err.message) ||
    /Minified React error #418/.test(err.message) ||
    /Minified React error #423/.test(err.message) ||
    // Benign, spec-noise-only browser message emitted by ResizeObserver-driven
    // layout (the ballot views). It is not an application error and must not fail
    // the toggle regression test — genuine app exceptions still bubble up.
    /ResizeObserver loop/.test(err.message)
  ) {
    return false;
  }
});
