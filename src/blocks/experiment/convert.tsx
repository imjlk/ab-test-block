import {
	serialize,
	cloneBlock,
	createBlock,
	type BlockInstance,
} from '@wordpress/blocks';
import {
	BlockControls,
	store as blockEditorStore,
} from '@wordpress/block-editor';
import {
	Button,
	Modal,
	SelectControl,
	ToolbarButton,
	ToolbarGroup,
} from '@wordpress/components';
import { select, useDispatch, useSelect } from '@wordpress/data';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { createDefaultVariantAttributes } from '../../lib/defaults';
import { sanitizeExperimentAttributes } from '../../lib/experiment';
import { toggleClassNameToken } from './cta';
import type { VariantKey } from '../../types';

const supported = new Set( [
	'core/button',
	'core/buttons',
	'core/group',
	'core/heading',
	'core/paragraph',
	'core/image',
	'core/cover',
	'core/columns',
	'core/list',
] );

function containsExperiment( block: BlockInstance ): boolean {
	return (
		block.name === 'abtest-block/test' ||
		block.innerBlocks.some( containsExperiment )
	);
}

function copyContent(
	block: BlockInstance,
	stripMarker: boolean
): BlockInstance {
	const attrs: Record< string, unknown > = {};
	if ( stripMarker && typeof block.attributes.className === 'string' ) {
		attrs.className =
			toggleClassNameToken(
				block.attributes.className,
				'abtest-cta',
				false
			) || undefined;
	}
	return cloneBlock(
		block,
		attrs,
		block.innerBlocks.map( ( child ) => copyContent( child, stripMarker ) )
	);
}

export function CreateTest( { clientId }: { clientId: string } ) {
	const source = useSelect(
		( lookup: any ) => {
			const editor = lookup( blockEditorStore );
			const block = editor.getBlock( clientId ) as
				| BlockInstance
				| undefined;
			if (
				! block ||
				! supported.has( block.name ) ||
				editor.getBlockParentsByBlockName(
					clientId,
					'abtest-block/test'
				).length
			) {
				return;
			}
			// A core/button cannot live outside its own core/buttons container.
			const target =
				block.name === 'core/button'
					? editor.getBlock( editor.getBlockRootClientId( clientId ) )
					: block;
			if (
				! target ||
				( block.name === 'core/button' &&
					( target.name !== 'core/buttons' ||
						target.innerBlocks.length !== 1 ||
						! editor.canRemoveBlock( clientId ) ) ) ||
				! editor.canRemoveBlock( target.clientId ) ||
				! editor.canInsertBlockType(
					'abtest-block/test',
					editor.getBlockRootClientId( target.clientId )
				) ||
				containsExperiment( target )
			) {
				return;
			}
			return target as BlockInstance;
		},
		[ clientId ]
	);
	const { replaceBlocks, selectBlock } = useDispatch(
		blockEditorStore as never
	) as {
		selectBlock: ( id: string ) => void;
		replaceBlocks: ( id: string, blocks: BlockInstance[] ) => void;
	};
	if ( ! source ) {
		return null;
	}
	function convert( original: BlockInstance ) {
		const children = ( [ 'a', 'b' ] as const ).map( ( key ) =>
			createBlock(
				'abtest-block/variant',
				createDefaultVariantAttributes( key ),
				[ copyContent( original, false ) ]
			)
		);
		const experiment = createBlock(
			'abtest-block/test',
			sanitizeExperimentAttributes( {} ),
			children
		);
		replaceBlocks( original.clientId, [ experiment ] );
		// A button is selected inside its Buttons container. Replacing the
		// container otherwise drops selection and leaves a blank inspector.
		selectBlock( experiment.clientId );
	}
	return (
		<BlockControls>
			<ToolbarGroup>
				<ToolbarButton
					label={ __( 'Create A/B Test', 'wptypia-ab-test-block' ) }
					onClick={ () => convert( source ) }
				>
					{ __( 'Create A/B Test', 'wptypia-ab-test-block' ) }
				</ToolbarButton>
			</ToolbarGroup>
		</BlockControls>
	);
}

export function ApplyWinner( {
	clientId,
	suggested,
}: {
	clientId: string;
	suggested?: VariantKey;
} ) {
	const [ selected, setSelected ] = useState< VariantKey >();
	const { editPost } = useDispatch( 'core/editor' as never ) as {
		editPost: ( edits: { meta: Record< string, unknown > } ) => void;
	};
	const variants = useSelect(
		( lookup: any ) => {
			const editor = lookup( blockEditorStore );
			if ( ! editor.canRemoveBlock( clientId ) ) {
				return [];
			}
			const destination = editor.getBlockRootClientId( clientId );
			return ( editor.getBlocks( clientId ) as BlockInstance[] ).filter(
				( variant ) =>
					variant.name === 'abtest-block/variant' &&
					variant.innerBlocks.length > 0 &&
					variant.innerBlocks.every( ( child ) =>
						editor.canInsertBlockType( child.name, destination )
					)
			);
		},
		[ clientId ]
	);
	const { replaceBlocks } = useDispatch( blockEditorStore as never ) as {
		replaceBlocks: ( id: string, blocks: BlockInstance[] ) => void;
	};
	const options = variants.map( ( block ) => ( {
		label: sprintf(
			/* translators: %s: variant key */ __(
				'Variant %s',
				'wptypia-ab-test-block'
			),
			String( block.attributes.variantKey ).toUpperCase()
		),
		value: block.attributes.variantKey as VariantKey,
	} ) );
	const choice = variants.find(
		( block ) => block.attributes.variantKey === selected
	);
	const title = __( 'Apply winner', 'wptypia-ab-test-block' );
	const close = () => setSelected( undefined );
	return (
		<>
			<Button
				variant="secondary"
				disabled={ ! options.length }
				onClick={ () =>
					setSelected(
						options.find( ( opt ) => opt.value === suggested )
							?.value ?? options[ 0 ].value
					)
				}
			>
				{ title }
			</Button>
			{ selected && (
				<Modal title={ title } onRequestClose={ close }>
					<p>
						{ __(
							'Only the selected blocks will remain. Save the post to archive this experiment.',
							'wptypia-ab-test-block'
						) }
					</p>
					<SelectControl
						label={ __( 'Winner', 'wptypia-ab-test-block' ) }
						options={ options }
						value={ selected }
						onChange={ ( key ) => setSelected( key ) }
					/>
					<div className="wp-block-abtest-block-test__field-actions">
						<Button variant="secondary" onClick={ close }>
							{ __( 'Cancel', 'wptypia-ab-test-block' ) }
						</Button>
						<Button
							variant="primary"
							disabled={ ! choice }
							onClick={ () => {
								if ( choice ) {
									const published = choice.innerBlocks.map(
										( child ) => copyContent( child, true )
									);
									const editor = select(
										blockEditorStore as never
									) as any;
									const original =
										editor.getBlock( clientId );
									const current = original?.attributes;
									const path = [
										...editor.getBlockParents( clientId ),
										clientId,
									]
										.map( ( id: string ) =>
											editor.getBlockIndex( id )
										)
										.join( '/' );
									const meta = (
										select( 'core/editor' as never ) as any
									 ).getEditedPostAttribute( 'meta' );
									if (
										meta &&
										'_ab_test_block_applied' in meta &&
										current?.blockInstanceId
									) {
										editPost( {
											meta: {
												...( '_ab_test_block_backups' in
													meta && {
													_ab_test_block_backups: {
														...meta._ab_test_block_backups,
														[ current.blockInstanceId ]:
															{
																path,
																original:
																	serialize( [
																		original,
																	] ),
																published:
																	serialize(
																		published
																	),
															},
													},
												} ),
												_ab_test_block_applied: {
													...( meta._ab_test_block_applied ??
														{} ),
													[ current.blockInstanceId ]:
														selected,
												},
											},
										} );
									}
									replaceBlocks( clientId, published );
								}
							} }
						>
							{ title }
						</Button>
					</div>
				</Modal>
			) }
		</>
	);
}
