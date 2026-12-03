import { getHttpErrorMessage } from "../../src/utils/errorHelpers.js";
import { API_MESSAGE } from "../../src/utils/constants.js";

test.each([
  [418, API_MESSAGE.REQUEST_FAILED],
  [502, API_MESSAGE.INTERNAL_SERVER_ERROR],
])("returns a safe fallback for unmapped status %s", (status, message) => {
  expect(getHttpErrorMessage(status)).toBe(message);
});
