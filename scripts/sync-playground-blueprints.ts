/* eslint-disable no-console */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

import { buildCanonicalExperimentMarkup } from './canonical-demo';

const DEFAULT_BRANCH = 'playground-build';
const DEFAULT_LANDING_PAGE = '/wp-admin/post.php?post=1001&action=edit';
const DEFAULT_PHP_VERSION = '8.3';
const DEFAULT_WP_VERSION = 'latest';
const BLUEPRINT_DIR = '.wordpress-org/blueprints';
const WORDPRESS_ORG_TEMPLATE = `${ BLUEPRINT_DIR }/blueprint.template.json`;
const GITHUB_TEMPLATE = `${ BLUEPRINT_DIR }/github-blueprint.template.json`;
const WORDPRESS_ORG_BLUEPRINT = `${ BLUEPRINT_DIR }/blueprint.json`;
const GITHUB_BLUEPRINT = `${ BLUEPRINT_DIR }/github-blueprint.json`;
const DEMO_POST_CONTENT = `${ BLUEPRINT_DIR }/demo-post-content.html`;
const DEFAULT_PLUGIN_ZIP_NAME = 'wptypia-ab-test-block.zip';

type JsonRecord = Record< string, unknown >;

function getArgValue( flag: string ) {
	const direct = process.argv.find( ( arg ) =>
		arg.startsWith( `${ flag }=` )
	);
	if ( direct ) {
		return direct.slice( flag.length + 1 );
	}

	const index = process.argv.indexOf( flag );
	if ( index >= 0 ) {
		return process.argv[ index + 1 ];
	}

	return undefined;
}

function hasFlag( flag: string ) {
	return process.argv.includes( flag );
}

function normalizeRepositorySlug( value: string ) {
	const trimmed = value.trim().replace( /\.git$/, '' );
	const sshMatch = trimmed.match( /^git@github\.com:(.+\/.+)$/ );

	if ( sshMatch?.[ 1 ] ) {
		return sshMatch[ 1 ];
	}

	const httpsMatch = trimmed.match( /^https:\/\/github\.com\/(.+\/.+)$/ );

	if ( httpsMatch?.[ 1 ] ) {
		return httpsMatch[ 1 ];
	}

	return trimmed;
}

function getRepositorySlug() {
	const repoUrl = getArgValue( '--repo-url' );
	if ( repoUrl ) {
		return normalizeRepositorySlug( repoUrl );
	}

	if (
		typeof process.env.GITHUB_REPOSITORY === 'string' &&
		process.env.GITHUB_REPOSITORY.length > 0
	) {
		return process.env.GITHUB_REPOSITORY;
	}

	const remoteUrl = execSync( 'git remote get-url origin', {
		encoding: 'utf8',
	} ).trim();

	return normalizeRepositorySlug( remoteUrl );
}

function getBranchName() {
	return getArgValue( '--branch' ) ?? DEFAULT_BRANCH;
}

function replaceQuotedPlaceholder(
	template: string,
	token: string,
	value: string
) {
	return template.replaceAll( `"__${ token }__"`, JSON.stringify( value ) );
}

function getPlaygroundDemoPostContent() {
	const experiment = buildCanonicalExperimentMarkup( {
		blockInstanceId: 'playdemo01',
		experimentId: 'newsletter_cta',
		experimentLabel: 'Newsletter button copy',
		previewQueryKey: 'ab_newsletter',
		// Playground's PHP request handler has its own cookie store. Let
		// visitors try either version without depending on browser cookies.
		stickyAssignment: false,
	} );
	// The shared editor needs exactly one button per variant. Keep the
	// common introduction outside the test and use a real in-page target.
	const intro = experiment.match(
		/<!-- wp:heading [\s\S]*?<!-- \/wp:paragraph -->/
	)?.[ 0 ];
	if ( ! intro || experiment.split( intro ).length !== 3 ) {
		throw new Error(
			'Expected both demo variants to share an introduction.'
		);
	}
	return [
		intro,
		experiment
			.replaceAll( intro, '' )
			.replaceAll( '#subscribe', '#demo-click' ),
		'<!-- wp:paragraph {"anchor":"demo-click"} --><p id="demo-click"><strong>Try it.</strong> Switch between A and B or choose <strong>Edit buttons together</strong> and save your changes. Open the published post, click the button, then return to the editor and choose <strong>View results</strong>.</p><!-- /wp:paragraph -->',
		'<!-- wp:paragraph --><p>This demo picks a version on each page load. Clicks stay in your browser and never subscribe you.</p><!-- /wp:paragraph -->',
	].join( '\n\n' );
}

function buildRunPhpCode( demoPostContent: string ) {
	return `<?php
if ( ! function_exists( 'wp_insert_post' ) ) {
\trequire_once '/wordpress/wp-load.php';
}

// Open the sample without covering the experiment with the welcome tour.
$preferences = get_user_option( 'persisted_preferences', 1 );
$preferences = is_array( $preferences ) ? $preferences : array();
$preferences['core/edit-post']['welcomeGuide'] = false;
$preferences['core/editor']['welcomeGuide'] = false;
$preferences['_modified'] = gmdate( 'c' );
update_user_option( 1, 'persisted_preferences', $preferences );

$post_id = 1001;
$demo_content = <<<'HTML'
${ demoPostContent }
HTML;

if ( ! get_post( $post_id ) ) {
	$result = wp_insert_post( wp_slash( array(
		'import_id' => $post_id,
		'post_author' => 1,
		'post_title' => 'The Sunday Letter',
		'post_content' => $demo_content,
		'post_type' => 'post',
		'post_status' => 'publish',
		'comment_status' => 'closed',
		'post_excerpt' => 'Which button would you click? Switch between A and B to compare two invitations to the same newsletter.',
	) ), true );
	if ( is_wp_error( $result ) ) {
		throw new Exception( $result->get_error_message() );
	}
}
`;
}

function hydrateTemplate(
	templatePath: string,
	replacements: Record< string, string >
) {
	let template = fs.readFileSync( templatePath, 'utf8' );

	for ( const [ token, value ] of Object.entries( replacements ) ) {
		template = replaceQuotedPlaceholder( template, token, value );
	}

	return JSON.parse( template ) as JsonRecord;
}

function getRawGithubZipUrl( repositorySlug: string, branch: string ) {
	return `https://raw.githubusercontent.com/${ repositorySlug }/${ branch }/${ DEFAULT_PLUGIN_ZIP_NAME }`;
}

function getRawGithubBlueprintUrl( repositorySlug: string, branch: string ) {
	return `https://raw.githubusercontent.com/${ repositorySlug }/${ branch }/demo.json`;
}

function buildPlaygroundUrl( blueprintUrl: string ) {
	return `https://playground.wordpress.net/?blueprint-url=${ blueprintUrl }`;
}

function writeJsonFile( targetPath: string, data: unknown ) {
	fs.writeFileSync( targetPath, `${ JSON.stringify( data, null, '\t' ) }\n` );
}

function syncBlueprintFiles() {
	const repositorySlug = getRepositorySlug();
	const branch = getBranchName();
	const demoPostContent = getPlaygroundDemoPostContent();

	fs.writeFileSync( DEMO_POST_CONTENT, `${ demoPostContent }\n` );
	const githubBlueprint = hydrateTemplate( GITHUB_TEMPLATE, {
		LANDING_PAGE: DEFAULT_LANDING_PAGE,
		PHP_VERSION: DEFAULT_PHP_VERSION,
		PLUGIN_ZIP_URL:
			getArgValue( '--plugin-zip-url' ) ??
			getRawGithubZipUrl( repositorySlug, branch ),
		RUN_PHP_CODE: buildRunPhpCode( demoPostContent ),
		WP_VERSION: DEFAULT_WP_VERSION,
	} );
	const wordpressOrgBlueprint = hydrateTemplate( WORDPRESS_ORG_TEMPLATE, {
		LANDING_PAGE: DEFAULT_LANDING_PAGE,
		PHP_VERSION: DEFAULT_PHP_VERSION,
		RUN_PHP_CODE: buildRunPhpCode( demoPostContent ),
		WP_VERSION: DEFAULT_WP_VERSION,
	} );

	writeJsonFile( WORDPRESS_ORG_BLUEPRINT, wordpressOrgBlueprint );
	writeJsonFile( GITHUB_BLUEPRINT, githubBlueprint );

	console.log( `✅ Synced ${ WORDPRESS_ORG_BLUEPRINT }` );
	console.log( `✅ Synced ${ GITHUB_BLUEPRINT }` );
}

function printLinks() {
	const repositorySlug = getRepositorySlug();
	const branch = getBranchName();
	const blueprintUrl = getRawGithubBlueprintUrl( repositorySlug, branch );

	console.log( `Blueprint URL: ${ blueprintUrl }` );
	console.log( `Playground URL: ${ buildPlaygroundUrl( blueprintUrl ) }` );
}

function printInlineBlueprint() {
	const repositorySlug = getRepositorySlug();
	const branch = getBranchName();
	const githubBlueprint = hydrateTemplate( GITHUB_TEMPLATE, {
		LANDING_PAGE: DEFAULT_LANDING_PAGE,
		PHP_VERSION: DEFAULT_PHP_VERSION,
		PLUGIN_ZIP_URL:
			getArgValue( '--plugin-zip-url' ) ??
			getRawGithubZipUrl( repositorySlug, branch ),
		RUN_PHP_CODE: buildRunPhpCode( getPlaygroundDemoPostContent() ),
		WP_VERSION: DEFAULT_WP_VERSION,
	} );

	process.stdout.write( `${ JSON.stringify( githubBlueprint ) }\n` );
}

function main() {
	if ( hasFlag( '--stdout-blueprint' ) ) {
		printInlineBlueprint();
		return;
	}

	if ( hasFlag( '--print-links' ) ) {
		printLinks();
		return;
	}

	syncBlueprintFiles();
}

main();
