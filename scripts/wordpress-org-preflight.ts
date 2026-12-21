/* eslint-disable no-console */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { locales, catalogPath } from './locales';
import os from 'node:os';
import path from 'node:path';

import {
	assertPublishableAssetsExist,
	assertReleaseVersionConsistency,
	assertZipExists,
	listZipEntries,
	PLUGIN_SLUG,
	PUBLISHABLE_ASSET_MAP,
	stageWordPressOrgLayout,
} from './wordpress-org-utils';

function assert( condition: unknown, message: string ): asserts condition {
	if ( ! condition ) {
		throw new Error( message );
	}
}

function readVersionFromPluginHeader( contents: string ) {
	return contents.match( /^ \* Version:\s*(.+)$/m )?.[ 1 ]?.trim() ?? '';
}

function readStableTag( contents: string ) {
	return contents.match( /^Stable tag:\s*(.+)$/m )?.[ 1 ]?.trim() ?? '';
}

function readJsonVersion( contents: string ) {
	const json = JSON.parse( contents ) as { version?: unknown };
	return typeof json.version === 'string' ? json.version : '';
}

function readZipEntry( entryPath: string ) {
	return execFileSync(
		'unzip',
		[ '-p', 'wptypia-ab-test-block.zip', entryPath ],
		{
			encoding: 'utf8',
		}
	);
}

function main() {
	const version = assertReleaseVersionConsistency();
	assertPublishableAssetsExist();
	assertZipExists();

	const readme = fs.readFileSync( 'readme.txt', 'utf8' );
	const { core } = JSON.parse( fs.readFileSync( '.wp-env.json', 'utf8' ) );
	assert(
		readme.includes( 'Tested up to: ' + core.split( '#' )[ 1 ] ),
		'Update the test environment and Tested up to header together.'
	);
	assert(
		readme.includes( '= ' + version + ' =' ),
		'Missing release notes in readme.txt.'
	);
	const captions =
		readme
			.split( '== Screenshots ==' )[ 1 ]
			?.split( '==' )[ 0 ]
			?.trim()
			.split( '\n' ) ?? [];
	const screenshots = PUBLISHABLE_ASSET_MAP.filter( ( asset ) =>
		/^screenshot-\d+\.png$/.test( asset.target )
	);
	assert(
		screenshots.length === captions.length &&
			captions.every( ( caption, i ) =>
				caption.startsWith( i + 1 + '. ' )
			),
		'Screenshot captions and images must correspond.'
	);
	for ( const asset of PUBLISHABLE_ASSET_MAP ) {
		if ( ! asset.target.endsWith( '.png' ) ) {
			continue;
		}
		const bytes = fs.readFileSync( asset.source );
		const size = asset.target.match( /-(\d+)x(\d+)/ );
		const limits = { banner: 4, icon: 1, screenshot: 10 };
		const limit =
			limits[ asset.target.split( '-' )[ 0 ] as keyof typeof limits ];
		assert(
			bytes.readUInt32BE( 0 ) === 0x89504e47 &&
				bytes.length <= limit * 1024 * 1024,
			'Invalid image or file size for ' + asset.source
		);
		if ( size ) {
			assert(
				bytes.readUInt32BE( 16 ) === Number( size[ 1 ] ) &&
					bytes.readUInt32BE( 20 ) === Number( size[ 2 ] ),
				'Invalid dimensions for ' + asset.source
			);
		}
	}
	for ( const { code, suffix } of locales ) {
		for ( const [ index ] of screenshots.entries() ) {
			const base = '.wordpress-org/screenshot-' + ( index + 1 );
			if ( suffix ) {
				assert(
					! fs
						.readFileSync( base + suffix + '.png' )
						.equals( fs.readFileSync( base + '.png' ) ),
					'Untranslated screenshot in ' + code
				);
			}
		}
	}
	const zipEntries = listZipEntries();
	assert(
		zipEntries.every(
			( file ) =>
				file.startsWith( PLUGIN_SLUG + '/' ) &&
				! /blocks\/test\/|\.wordpress-org|node_modules|\.git\/|README\.md|\.DS_Store|\.env$|\.map$/.test(
					file
				)
		),
		'Unexpected files in the install ZIP.'
	);
	assert(
		readZipEntry( PLUGIN_SLUG + '/readme.txt' ) === readme,
		'The ZIP readme is stale.'
	);
	// Block Directory policy. One insertable parent, a private child, editor-only UI.
	const parent = JSON.parse(
		readZipEntry( PLUGIN_SLUG + '/build/blocks/experiment/block.json' )
	);
	const child = JSON.parse(
		readZipEntry( PLUGIN_SLUG + '/build/blocks/variant/block.json' )
	);
	const header = readZipEntry( PLUGIN_SLUG + '/' + PLUGIN_SLUG + '.php' );
	const expectedTitle = 'WPTypia A/B Test Block';
	assert(
		header.match( /^ \* Plugin Name:\s*(.+)$/m )?.[ 1 ] === expectedTitle &&
			readme.startsWith( '=== ' + expectedTitle + ' ===' ) &&
			header.match( /^ \* Text Domain:\s*(.+)$/m )?.[ 1 ] ===
				PLUGIN_SLUG &&
			parent.textdomain === PLUGIN_SLUG &&
			child.textdomain === PLUGIN_SLUG,
		'Check the directory name, plugin header and both block text domains.'
	);
	assert(
		parent.name === 'abtest-block/test' &&
			child.name === 'abtest-block/variant' &&
			parent.editorScript &&
			parent.style &&
			parent.allowedBlocks?.length === 1 &&
			parent.allowedBlocks[ 0 ] === child.name &&
			child.parent?.length === 1 &&
			child.parent[ 0 ] === parent.name &&
			child.supports.inserter === false,
		'Keep the variant dependent on the single insertable block.'
	);
	for ( const file of zipEntries.filter( ( entry ) =>
		entry.endsWith( '.php' )
	) ) {
		assert(
			! /(?:wp-cli|typia-validator)\.php$/.test( file ) &&
				! /\b(?:add_(?:menu|submenu|options|management|dashboard|theme|plugins|users)_page|register_setting|add_shortcode|wp_add_dashboard_widget|wp_add_privacy_policy_content)\s*\(/.test(
					readZipEntry( file )
				),
			'Keep non-block UI and development tools outside the install ZIP: ' +
				file
		);
	}
	const requiredZipEntries = [
		PLUGIN_SLUG + '/includes/goals.js',
		PLUGIN_SLUG + '/build/api-schemas/assign-request.schema.json',
		PLUGIN_SLUG + '/build/api-schemas/runs-response.schema.json',
		...fs
			.readdirSync( 'includes' )
			.filter( ( file ) => file.endsWith( '.php' ) )
			.map( ( file ) => PLUGIN_SLUG + '/includes/' + file ),
		PLUGIN_SLUG + '/LICENSE',
		PLUGIN_SLUG + '/bun.lock',
		PLUGIN_SLUG + '/tools/eslint-wordpress.cjs',
		PLUGIN_SLUG + '/THIRD-PARTY-NOTICES.txt',
		PLUGIN_SLUG + '/src/blocks/experiment/view.ts',
		PLUGIN_SLUG + '/webpack.config.js',
		PLUGIN_SLUG + '/build/blocks/variant/index.js',
		PLUGIN_SLUG + '/build/blocks/experiment/index.js',
		PLUGIN_SLUG + '/build/blocks/experiment/render.php',
		PLUGIN_SLUG + '/build/api-schemas/record-event-request.schema.json',
		PLUGIN_SLUG + '/build/api-schemas/routes.openapi.json',
		PLUGIN_SLUG + '/src/api-routes.ts',
		PLUGIN_SLUG + '/scripts/sync-rest-contracts.ts',
		`${ PLUGIN_SLUG }/wptypia-ab-test-block.php`,
		`${ PLUGIN_SLUG }/readme.txt`,
		`${ PLUGIN_SLUG }/build/blocks/experiment/block.json`,
		`${ PLUGIN_SLUG }/build/blocks/experiment/view.js`,
	];

	for ( const entry of requiredZipEntries ) {
		assert(
			zipEntries.includes( entry ),
			`Zip preflight failed: missing ${ entry } in ${ PLUGIN_SLUG }.zip`
		);
	}

	assert(
		readZipEntry( PLUGIN_SLUG + '/bun.lock' ) ===
			fs.readFileSync( 'bun.lock', 'utf8' ),
		'The install ZIP must ship the exact build dependency versions.'
	);
	const moduleAsset = readZipEntry(
		PLUGIN_SLUG + '/build/blocks/experiment/view.asset.php'
	);
	assert(
		moduleAsset.includes( "'@wordpress/interactivity'" ) &&
			/'type'\s*=>\s*'module'/.test( moduleAsset ),
		'The visitor module requires the WordPress Interactivity API.'
	);
	for ( const filename of fs
		.readdirSync( 'src/api-schemas' )
		.filter( ( name ) => name.endsWith( '.json' ) ) ) {
		const schema = 'api-schemas/' + filename;
		const source = fs.readFileSync( 'src/' + schema, 'utf8' );
		assert(
			readZipEntry( PLUGIN_SLUG + '/build/' + schema ) === source &&
				readZipEntry( PLUGIN_SLUG + '/src/' + schema ) === source,
			'Outdated API schema ' + filename
		);
	}

	const packagedPackageVersion = readJsonVersion(
		readZipEntry( `${ PLUGIN_SLUG }/package.json` )
	);
	const packagedPluginVersion = readVersionFromPluginHeader(
		readZipEntry( `${ PLUGIN_SLUG }/wptypia-ab-test-block.php` )
	);
	const packagedStableTag = readStableTag(
		readZipEntry( `${ PLUGIN_SLUG }/readme.txt` )
	);
	const packagedTestBlockVersion = readJsonVersion(
		readZipEntry( `${ PLUGIN_SLUG }/build/blocks/experiment/block.json` )
	);
	const packagedVariantBlockVersion = readJsonVersion(
		readZipEntry( `${ PLUGIN_SLUG }/build/blocks/variant/block.json` )
	);

	assert(
		packagedPackageVersion === version,
		`Zip preflight failed: packaged package.json version ${ packagedPackageVersion } does not match ${ version }.`
	);
	assert(
		packagedPluginVersion === version,
		`Zip preflight failed: packaged plugin header version ${ packagedPluginVersion } does not match ${ version }.`
	);
	assert(
		packagedStableTag === version,
		`Zip preflight failed: packaged Stable tag ${ packagedStableTag } does not match ${ version }.`
	);
	assert(
		packagedTestBlockVersion === version,
		`Zip preflight failed: packaged test block.json version ${ packagedTestBlockVersion } does not match ${ version }.`
	);
	assert(
		packagedVariantBlockVersion === version,
		`Zip preflight failed: packaged variant block.json version ${ packagedVariantBlockVersion } does not match ${ version }.`
	);

	const stageRoot = fs.mkdtempSync(
		path.join(
			os.tmpdir(),
			'wptypia-ab-test-block-wordpress-org-preflight-'
		)
	);

	try {
		const staged = stageWordPressOrgLayout( stageRoot );
		for ( const { code, suffix } of locales ) {
			if ( ! suffix ) {
				continue;
			}
			for ( const file of [
				catalogPath( code ),
				'languages/wptypia-ab-test-block-' + code + '.mo',
			] ) {
				assert(
					fs
						.readFileSync( file )
						.equals(
							fs.readFileSync(
								path.join( staged.trunkDir, file )
							)
						),
					'Stale translation ' + file
				);
			}
		}
		const requiredStagedPaths = [
			path.join( staged.trunkDir, 'wptypia-ab-test-block.php' ),
			path.join( staged.trunkDir, 'readme.txt' ),
			path.join(
				staged.trunkDir,
				'build',
				'blocks',
				'experiment',
				'block.json'
			),
			path.join( staged.tagDir, 'wptypia-ab-test-block.php' ),
			path.join( staged.tagDir, 'readme.txt' ),
			...PUBLISHABLE_ASSET_MAP.map( ( asset ) =>
				path.join( staged.assetsDir, asset.target )
			),
		];

		for ( const stagedPath of requiredStagedPaths ) {
			assert(
				fs.existsSync( stagedPath ),
				`WordPress.org staging preflight failed: missing ${ stagedPath }`
			);
		}

		assert(
			! fs.existsSync( path.join( staged.trunkDir, 'README.md' ) ),
			'WordPress.org trunk should not contain README.md; readme.txt must remain the source of truth.'
		);

		const stagedTrunkPluginVersion = readVersionFromPluginHeader(
			fs.readFileSync(
				path.join( staged.trunkDir, 'wptypia-ab-test-block.php' ),
				'utf8'
			)
		);
		const stagedTrunkStableTag = readStableTag(
			fs.readFileSync(
				path.join( staged.trunkDir, 'readme.txt' ),
				'utf8'
			)
		);
		const stagedTrunkBlockVersion = readJsonVersion(
			fs.readFileSync(
				path.join(
					staged.trunkDir,
					'build',
					'blocks',
					'experiment',
					'block.json'
				),
				'utf8'
			)
		);
		const stagedTagPluginVersion = readVersionFromPluginHeader(
			fs.readFileSync(
				path.join( staged.tagDir, 'wptypia-ab-test-block.php' ),
				'utf8'
			)
		);

		assert(
			stagedTrunkPluginVersion === version &&
				stagedTrunkStableTag === version &&
				stagedTrunkBlockVersion === version &&
				stagedTagPluginVersion === version,
			`WordPress.org staging preflight failed: staged payload versions are not fully aligned with ${ version }.`
		);

		console.log(
			`✅ WordPress.org preflight passed for version ${ version }.`
		);
		console.log( `   trunk: ${ staged.trunkDir }` );
		console.log( `   tag:   ${ staged.tagDir }` );
		console.log( `   assets:${ staged.assetsDir }` );
	} finally {
		fs.rmSync( stageRoot, { recursive: true, force: true } );
	}
}

main();
