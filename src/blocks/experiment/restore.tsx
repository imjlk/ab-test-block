import {
	parse,
	serialize,
	cloneBlock,
	type BlockInstance,
} from '@wordpress/blocks';
import { Button, Modal } from '@wordpress/components';
import { dispatch, select, useSelect } from '@wordpress/data';
import { store as blockEditorStore } from '@wordpress/block-editor';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import type { ExperimentRun } from '../../api-types';
import { generateBlockInstanceId } from '../../lib/ids';
import { getDuplicateAttributes } from './identity';

type Backup = { original: string; published: string; path: string };

function locate(
	blocks: BlockInstance[],
	winner: BlockInstance[],
	parent = ''
) {
	const matches: Array< { parent: string; ids: string[] } > = [];
	const markup = serialize( winner );
	function visit( siblings: BlockInstance[], root: string ) {
		siblings.forEach( ( block, index ) => {
			if (
				block.name === winner[ 0 ].name &&
				index + winner.length <= siblings.length
			) {
				const range = siblings.slice( index, index + winner.length );
				if ( serialize( range ) === markup ) {
					matches.push( {
						parent: root,
						ids: range.map( ( entry ) => entry.clientId ),
					} );
				}
			}
			// Do not cross into a different test or a synced pattern.
			if (
				block.name !== 'abtest-block/test' &&
				block.name !== 'core/block'
			) {
				visit( block.innerBlocks, block.clientId );
			}
		} );
	}
	visit( blocks, parent );
	return matches.length === 1 ? matches[ 0 ] : undefined;
}

function getPlan( run: ExperimentRun, backup: Backup ) {
	const editor = select( blockEditorStore as never ) as any;
	const originals = parse( backup.original );
	const [ original ] = originals;
	const winner = parse( backup.published );
	if (
		originals.length !== 1 ||
		original.name !== 'abtest-block/test' ||
		! original.isValid ||
		original.attributes.blockInstanceId !== run.blockInstanceId ||
		! winner.length ||
		editor
			.getBlocksByName( original.name )
			.some(
				( id: string ) =>
					editor.getBlockAttributes( id )?.blockInstanceId ===
					run.blockInstanceId
			)
	) {
		return;
	}
	const match = locate( editor.getBlocks(), winner );
	if (
		match &&
		[ ...editor.getBlockParents( match.ids[ 0 ] ), match.ids[ 0 ] ]
			.map( ( id: string ) => editor.getBlockIndex( id ) )
			.join( '/' ) === backup.path &&
		match.ids.every( ( id ) => editor.canRemoveBlock( id ) ) &&
		editor.canInsertBlockType( original.name, match.parent )
	) {
		return { original, match };
	}
	if ( editor.canInsertBlockType( original.name, '' ) ) {
		return { original, match: undefined };
	}
}

export function RestoreExperiment( {
	run,
	close,
}: {
	run: ExperimentRun;
	close: () => void;
} ) {
	const backup = useSelect(
		( lookup: any ): Backup | undefined => {
			const editor = lookup( 'core/editor' );
			if ( Number( editor.getCurrentPostId() ) === run.postId ) {
				return editor.getEditedPostAttribute( 'meta' )
					?._ab_test_block_backups?.[ run.blockInstanceId ];
			}
		},
		[ run.postId, run.blockInstanceId ]
	);
	const [ plan, setPlan ] = useState< ReturnType< typeof getPlan > >();
	const [ failed, setFailed ] = useState( false );
	if ( ! backup ) {
		return null;
	}
	const title = __( 'Restore experiment', 'wptypia-ab-test-block' );
	const cancel = () => {
		setPlan( undefined );
		setFailed( false );
	};
	const inspect = () => {
		try {
			const next = getPlan( run, backup );
			setPlan( next );
			setFailed( ! next );
		} catch {
			setFailed( true );
		}
	};
	const restore = () => {
		// Revalidate the content and editor locks at confirmation time.
		let current;
		try {
			current = getPlan( run, backup );
		} catch {
			setFailed( true );
			return;
		}
		if (
			! current ||
			JSON.stringify( plan?.match ) !== JSON.stringify( current.match )
		) {
			setFailed( true );
			return;
		}
		const actions = dispatch( blockEditorStore as never ) as any;
		const restored = cloneBlock( current.original, {
			...( current.match
				? {}
				: getDuplicateAttributes( generateBlockInstanceId() ) ),
			runState: 'paused',
			endUTC: undefined,
		} );
		if ( current.match ) {
			actions.replaceBlocks( current.match.ids, [ restored ] );
		} else {
			actions.insertBlocks( [ restored ], undefined, '' );
		}
		if (
			! ( select( blockEditorStore as never ) as any ).getBlock(
				restored.clientId
			)
		) {
			setFailed( true );
			return;
		}
		actions.selectBlock( restored.clientId );
		close();
	};
	return (
		<>
			<Button variant="secondary" onClick={ inspect }>
				{ title }
			</Button>
			{ ( plan || failed ) && (
				<Modal title={ title } onRequestClose={ cancel }>
					{ failed ? (
						<p role="alert">
							{ __(
								'Cannot restore here. Check block permissions and content.',
								'wptypia-ab-test-block'
							) }
						</p>
					) : (
						<p>
							{ plan?.match
								? __(
										'Replace the unchanged winner with the paused experiment? Save to confirm.',
										'wptypia-ab-test-block'
								  )
								: __(
										'The winner changed or is not unique. Append a paused copy without replacing content?',
										'wptypia-ab-test-block'
								  ) }
						</p>
					) }
					<Button variant="secondary" onClick={ cancel }>
						{ __( 'Cancel', 'wptypia-ab-test-block' ) }
					</Button>
					{ ! failed && (
						<Button variant="primary" onClick={ restore }>
							{ title }
						</Button>
					) }
				</Modal>
			) }
		</>
	);
}
