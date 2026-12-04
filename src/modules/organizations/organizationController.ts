import type { Request, RequestHandler, Response } from "express";

import { API_MESSAGE } from "../../utils/constants.js";
import { HttpError } from "../../types/httpError.js";
import { getHttpErrorMessage } from "../../utils/errorHelpers.js";
import { getLogger } from "../../infrastructure/logging/logger.js";
import { validateNameSchema } from "./organizationSchema.js";
import type { OrganizationService } from "./organizationService.js";

type OrganizationController = {
  validateOrganizationNameController: RequestHandler;
};

export function createOrganizationController(
  organizationService: OrganizationService,
): OrganizationController {
  async function validateOrganizationNameController(request: Request, response: Response) {
    const input = validateNameSchema.safeParse(request.body);

    if (!input.success) {
      getLogger().warn(
        { operation: "validateOrganizationNameController", status: 400 },
        "[organizationController] Request validation failed",
      );
      response.status(400).json({ message: API_MESSAGE.INVALID_INPUT });
      return;
    }

    try {
      const result = await organizationService.validateOrganizationName(input.data.name);
      getLogger().info(
        { operation: "validateOrganizationNameController", status: 200 },
        "[organizationController] Returning organization name availability response",
      );

      if (!result.available) {
        return response.status(200).json({
          name: result.name,
          available: false,
          message: API_MESSAGE.ORGANIZATION_NAME_TAKEN,
        });
      }

      return response.status(200).json({
        name: result.name,
        available: true,
      });
    } catch (error) {
      const status = error instanceof HttpError ? error.statusCode : 500;

      getLogger().error(
        { operation: "validateOrganizationNameController", status },
        "[organizationController] Organization name validation failed",
      );

      response.status(status).json({
        message: getHttpErrorMessage(status),
      });
    }
  }

  return { validateOrganizationNameController };
}
