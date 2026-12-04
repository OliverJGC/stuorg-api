import { API_MESSAGE, HTTP_STATUS_MESSAGES } from "./constants.js";

// Other layers may translate a status first, then this helper chooses a safe message for the resulting satus
export const getHttpErrorMessage = (status: number): string => {
  return (
    HTTP_STATUS_MESSAGES[status] ??
    (status >= 500 ? API_MESSAGE.INTERNAL_SERVER_ERROR : API_MESSAGE.REQUEST_FAILED)
  );
};
