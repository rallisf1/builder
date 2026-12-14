/**
 * @typedef {{ site_id: string, mode: 'zip' } | { site_id: string, mode?: never, repo_name: string, provider: 'github' | 'gitlab' }} DeploymentPayload
 */

/**
 * @typedef {Object} DeploymentResponse
 * @property {Object} repo - Information about the repository where the files are stored.
 * @property {number} created - Unix timestamp representing when the deployment was created.
 * @property {string} deploy_id - A unique identifier for the deployment.
 */

let listener = null

/**
 * Used externally to listen for deployments & perform the deployment.
 *
 * @async
 * @param {function} fn - The function to be invoked during deployment.
 * @param {DeploymentPayload} fn.payload - The site bundle & destination repo.
 * @param {boolean} fn.create_new - Flag indicating whether a new repository should be created if it doesn't exist.
 */
export function deploy_subscribe(fn) {
	listener = fn
}

export function deploy_unsubscribe() {
	listener = null
}

/**
 * Used internally to deploy the site
 * @param {DeploymentPayload} payload - The site bundle & destination repo
 * @param {boolean} create_new - Flag indicating whether a new repository should be created if it doesn't exist.
 * @returns {Promise<DeploymentResponse | Blob>}
 */
export async function deploy(payload, create_new) {
	if (!listener) throw new Error('Deployment is unavailable')
	return await listener(payload, create_new)
}
