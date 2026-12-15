/**
 * Environment variables that lead type-git's credential helper process to the endpoint of the
 * command that runs it. Kept out of the adapters so the runner can clear inherited values.
 */
export const CREDENTIAL_ADDRESS_ENV = 'TYPE_GIT_CREDENTIAL_ADDRESS';
export const CREDENTIAL_TOKEN_ENV = 'TYPE_GIT_CREDENTIAL_TOKEN';
