import type { ErrorRequestHandler, RequestHandler } from "express";

import { getLogger } from "../infrastructure/logging/logger.js";
import { API_MESSAGE } from "../utils/constants.js";

type ParserError = Error & {
    status?: number;
    type?: string;
};

const handleNotFound: RequestHandler = (_request, response) => {
    response.status(404).json({ message: API_MESSAGE.NOT_FOUND });
};

const handleError: ErrorRequestHandler = (error: ParserError, _request, response, _next) => {
    if (error instanceof SyntaxError && error.status === 400) {
        getLogger().error({ status: 400 }, "Invalid JSON request body");
        response.status(400).json({ message: API_MESSAGE.INVALID_JSON });
        return;
    }

    if (error?.type === "entity.too.large") {
        getLogger().error({ status: 413 }, "Request body too large");
        response.status(413).json({ message: API_MESSAGE.PAYLOAD_TOO_LARGE });
        return;
    }

    if (error?.type === "encoding.unsupported") {
        getLogger().error({ status: 415 }, "Unsupported request encoding");
        response.status(415).json({ message: API_MESSAGE.UNSUPPORTED_ENCODING });
        return;
    }

    if (response.headersSent) {
        response.destroy();
        return;
    }

    response.status(500).json({ message: API_MESSAGE.INTERNAL_SERVER_ERROR });
    getLogger().error({ status: 500 }, "Unexpected request failure");

};

export const handleErrorMiddleware = [handleNotFound, handleError] as const;
