import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
	defineBlockNesting,
	syncBlockMetadata,
	validateInnerBlocksTemplates,
	type BlockInnerBlocksTemplate,
} from '@wp-typia/block-runtime/metadata-core';
import {
	getCanonicalExperimentExample,
	getCanonicalVariantExample,
} from './canonical-demo';

const nesting = defineBlockNesting( {
	'abtest-block/test': { allowedBlocks: [ 'abtest-block/variant' ] },
	'abtest-block/variant': { parent: [ 'abtest-block/test' ] },
} );
const blocks = [
	{
		folder: 'experiment',
		name: 'abtest-block/test',
		sourceTypeName: 'AbTestExperimentAttributes',
		example: getCanonicalExperimentExample(),
	},
	{
		folder: 'variant',
		name: 'abtest-block/variant',
		sourceTypeName: 'AbTestVariantAttributes',
		example: getCanonicalVariantExample(),
	},
];

type Example = {
	name: string;
	attributes?: Record< string, unknown >;
	innerBlocks?: Example[];
};
function asTemplate( children: Example[] ): BlockInnerBlocksTemplate {
	return children.map( ( child ) => [
		child.name,
		child.attributes ?? {},
		asTemplate( child.innerBlocks ?? [] ),
	] );
}

async function main() {
	const check = process.argv.includes( '--check' );
	const temp = fs.mkdtempSync(
		path.join( os.tmpdir(), 'wptypia-ab-test-block-sync-' )
	);
	try {
		for ( const { folder, name, sourceTypeName, example } of blocks ) {
			const src = path.join( 'src/blocks', folder );
			const output = path.join( temp, folder );
			fs.mkdirSync( output );
			const blockJsonFile = path.join( output, 'block.json' );
			fs.copyFileSync( path.join( src, 'block.json' ), blockJsonFile );
			const result = await syncBlockMetadata( {
				blockJsonFile,
				nesting,
				sourceTypeName,
				typesFile: 'src/types.ts',
				manifestFile: path.join( output, 'typia.manifest.json' ),
				jsonSchemaFile: path.join( output, 'typia.schema.json' ),
				openApiFile: path.join( output, 'typia.openapi.json' ),
			} );
			if ( result.phpGenerationWarnings.length ) {
				throw new Error( result.phpGenerationWarnings.join( '\n' ) );
			}
			const metadata = JSON.parse(
				fs.readFileSync( blockJsonFile, 'utf8' )
			);
			if ( metadata.name !== name ) {
				throw new Error( 'Unexpected block name in ' + src );
			}
			// The inserter shows the same authored content as the Playground demo.
			validateInnerBlocksTemplates(
				{ [ name ]: asTemplate( example.innerBlocks ) },
				{ nesting }
			);
			metadata.example = example;
			fs.writeFileSync(
				blockJsonFile,
				JSON.stringify( metadata, null, '\t' ) + '\n'
			);

			// Compare the final example as well as the generated fields without
			// rewriting the checkout or touching watchers on an unchanged build.
			for ( const filename of fs.readdirSync( output ) ) {
				const target = path.join( src, filename );
				const content = fs.readFileSync(
					path.join( output, filename )
				);
				if (
					fs.existsSync( target ) &&
					fs.readFileSync( target ).equals( content )
				) {
					continue;
				}
				if ( check ) {
					throw new Error(
						'Stale ' + target + '. Run bun run sync-types.'
					);
				}
				fs.writeFileSync( target, content );
			}
		}
	} finally {
		fs.rmSync( temp, { force: true, recursive: true } );
	}
}

main().catch( ( error ) => {
	process.stderr.write( String( error ) + '\n' );
	process.exitCode = 1;
} );
