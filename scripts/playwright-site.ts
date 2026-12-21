import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Page } from 'playwright';

export const BASE_URL =
	process.env.AB_TEST_BLOCK_SITE_URL ?? 'http://localhost:8890';
const ADMIN_USER = process.env.AB_TEST_BLOCK_ADMIN_USER ?? 'admin';
const ADMIN_PASSWORD = process.env.AB_TEST_BLOCK_ADMIN_PASSWORD ?? 'password';

export function runWp( args: string[] ) {
	const container = process.env.AB_TEST_BLOCK_WP_CONTAINER;
	const command = container
		? 'docker'
		: join( process.cwd(), 'node_modules', '.bin', 'wp-env' );
	const prefix = container
		? [ 'exec', container, 'wp' ]
		: [ 'run', 'cli', 'wp' ];
	return execFileSync( command, [ ...prefix, ...args ], {
		encoding: 'utf8',
	} ).trim();
}

export async function loginToWpAdmin( page: Page ) {
	await page.goto( `${ BASE_URL }/wp-login.php`, {
		waitUntil: 'load',
	} );
	// Core defers username focus until after the login page has loaded.
	await page.locator( '#user_login:focus' ).waitFor();
	await page.locator( '#user_login' ).fill( ADMIN_USER );
	await page.locator( '#user_pass' ).fill( ADMIN_PASSWORD );
	await Promise.all( [
		page.waitForURL( /\/wp-admin\// ),
		page.locator( '#wp-submit' ).click(),
	] );
}

export async function openEditor( page: Page, postId: number ) {
	await page.goto(
		`${ BASE_URL }/wp-admin/post.php?post=${ postId }&action=edit`,
		{ waitUntil: 'domcontentloaded' }
	);
	await page.waitForSelector( 'iframe[name="editor-canvas"]' );
	const welcome = page.getByRole( 'dialog', {
		name: /Welcome to the editor/i,
	} );
	if ( await welcome.isVisible() ) {
		await page.keyboard.press( 'Escape' );
		await welcome.waitFor( { state: 'hidden' } );
	}
}
