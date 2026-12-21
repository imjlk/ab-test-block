import { CreateTest } from './convert';
import { getBlockType } from '@wordpress/blocks';
import {
	BlockControls,
	store as blockEditorStore,
} from '@wordpress/block-editor';
import { ToolbarButton, ToolbarGroup } from '@wordpress/components';
import { useDispatch, useSelect } from '@wordpress/data';
import { Fragment, type ComponentType } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { addFilter } from '@wordpress/hooks';

import {
	collectPrimaryCtaTargets,
	hasClassNameToken,
	toggleClassNameToken,
} from './cta';
import type { BlockRecord } from './editor-types';

function PrimaryCtaToolbar( { clientId }: { clientId: string } ) {
	const { selectedBlock, variant } = useSelect(
		( select: any ) => {
			const editor = select( blockEditorStore );
			const parents = editor.getBlockParentsByBlockName(
				clientId,
				'abtest-block/variant'
			) as string[];
			return {
				selectedBlock: editor.getBlock( clientId ) as
					| BlockRecord
					| undefined,
				variant: parents.length
					? ( editor.getBlock(
							parents[ parents.length - 1 ]
					  ) as BlockRecord )
					: undefined,
			};
		},
		[ clientId ]
	);
	const { updateBlockAttributes } = useDispatch(
		blockEditorStore as never
	) as {
		updateBlockAttributes: (
			targetClientId: string,
			nextAttributes: Record< string, unknown >
		) => void;
	};

	if (
		! variant ||
		! selectedBlock?.name ||
		getBlockType( selectedBlock.name )?.supports?.className === false
	) {
		return null;
	}
	const className =
		typeof selectedBlock.attributes.className === 'string'
			? selectedBlock.attributes.className
			: undefined;
	const isPrimaryCta = hasClassNameToken( className, 'abtest-cta' );
	const currentSelectedTarget = {
		clientId,
		className,
		variantInnerBlocks: variant.innerBlocks ?? [],
	};

	function togglePrimaryCta() {
		const shouldEnable = ! hasClassNameToken(
			currentSelectedTarget.className,
			'abtest-cta'
		);

		collectPrimaryCtaTargets(
			currentSelectedTarget.variantInnerBlocks
		).forEach( ( target ) => {
			const isTargetBlock =
				target.clientId === currentSelectedTarget.clientId;
			const nextClassName = toggleClassNameToken(
				target.className,
				'abtest-cta',
				shouldEnable && isTargetBlock
			);
			const currentClassName = target.className ?? '';

			if ( nextClassName === currentClassName ) {
				return;
			}

			updateBlockAttributes( target.clientId, {
				className: nextClassName,
			} );
		} );
	}

	return (
		<BlockControls>
			<ToolbarGroup>
				<ToolbarButton
					isPressed={ isPrimaryCta }
					label={ __( 'Primary CTA', 'wptypia-ab-test-block' ) }
					aria-label={
						isPrimaryCta
							? __(
									'Remove primary CTA',
									'wptypia-ab-test-block'
							  )
							: __(
									'Mark as primary CTA',
									'wptypia-ab-test-block'
							  )
					}
					showTooltip
					onClick={ togglePrimaryCta }
				>
					{ __( 'Primary CTA', 'wptypia-ab-test-block' ) }
				</ToolbarButton>
			</ToolbarGroup>
		</BlockControls>
	);
}

function withPrimaryCtaToolbar( BlockEdit: ComponentType< any > ) {
	return function AbTestPrimaryCtaBlockEdit( props: any ) {
		if (
			! props.isSelected ||
			props.name === 'abtest-block/test' ||
			props.name === 'abtest-block/variant'
		) {
			return <BlockEdit { ...props } />;
		}

		return (
			<Fragment>
				<BlockEdit { ...props } />
				<PrimaryCtaToolbar clientId={ props.clientId } />
				<CreateTest clientId={ props.clientId } />
			</Fragment>
		);
	};
}

addFilter(
	'editor.BlockEdit',
	'abtest-block/primary-cta-toolbar',
	withPrimaryCtaToolbar
);
