# API Conventions

1. Use `API_MESSAGE` from the constants module for all client-facing messages, including messages passed to `HttpError`.

2. Use camelCase for files, folders, functions, and variables; PascalCase for types; and UPPER_SNAKE_CASE for constants.

3. Prefer named exports throughout backend application code.

4. Use strict TypeScript, avoid `any`, and prefer `type` for application type definitions.

5. Write straightforward, self-documenting code with clear names and well-defined function signatures.

6. Test services and Zod schemas with unit tests, and controllers and routes together with integration tests. Cover success cases, errors, and edge cases without redundant tests.

7. Write readable, consistently formatted code. Follow these rules:
   - Always use curly braces for if, else, for, while, and do statements, even when the body contains a single statement.
   - Use `if` blocks for all conditional logic that would otherwise use a ternary operator.
   - Prefer an early return when a branch ends the function. Put the remaining path after the block.
   - Never compress control-flow statements, try/catch blocks, or function bodies onto one line.
   - Use 2-space indentation and separate logical sections with blank lines.
   - Prefer balanced formatting: keep short objects and arguments on one line when readable, but expand longer or more complex structures across multiple lines.
   - Avoid unnecessary line wrapping, deeply nested expressions, and overly compact code.
   - Follow the project's Prettier and ESLint configurations. Format and lint modified code before completing a task.

8. Use `getLogger()` for request-aware Pino logs. Don’t log sensitive data.

9. Use controlled log messages and structured fields for safe operation names, recognized provider codes, and statuses. Include an operation name and status when available, and prefix the message with the file name. For example:

   ```ts
   getLogger().info({ operation: "createOrganizationController", status: 201 }, "[organizationController] Returning organization creation response");
   ```

10. Let HTTP middleware log the final request outcome. Controllers may log the responses they intend to return.

11. Services log dependency failures once and log service decisions separately. Controllers log their own operation failures with the operation name, HTTP status, and a controlled message. Authentication middleware logs session restoration failures, using warnings for client errors and errors for server failures.

12. Log schema validation failures as warnings. Never log the request body or its values.

13. Write controller success messages about the response being returned. Write service success messages about the business or database action completed.

14. Follow semantic naming principles:
   - **Variables use nouns:** Describe the data, for example `organizationName` or `accessToken`.
   - **Functions use verb + noun:** Describe the action, for example `createOrganization()` or `getUser()`.
   - **Booleans use prefixes:** Start with `is`, `has`, `can`, or `should`, for example `isAuthenticated` or `hasPermission`.
   - **Avoid magic numbers and unclear abbreviations:** Use named constants and full words, for example `SECONDS_IN_A_DAY` instead of `86400`, and `organizationName` instead of `orgNm`.

   Allow framework-required names and familiar abbreviations such as API and ID.

15. Follow these rules for test mocks.
   - Keep mock data and functions in the test file that uses them. When a second test file needs the same mock, move it to `tests/mocks/` and import it in both.
   - Group shared mocks by entity in files such as `authMocks.ts`, `membershipMocks.ts`, and `organizationMocks.ts`.
   - Keep Jest mock registration calls, such as `jest.mock(...)`, and test-specific setup for navigation, API configuration, and fetch in the test files that use them.

16. Services must translate dependency errors into `HttpError` with an appropriate HTTP status code and client-facing message.

17. Controllers must catch service errors and return the `HttpError` status code and message directly.

18. Global error middleware handles invalid JSON, payload limits, unsupported encoding, unknown routes, and unexpected unhandled errors.
