import { DashboardButton } from './dashboard';
import { ApplyWinner } from './convert';
import { SamplePlanner } from './planning';
import { AudiencePanel } from './audience';
import { RunPanel } from './run-panel';
import { ExperimentField, TrafficPanel, VariantSwitcher } from './controls';
import { createBlock, getBlockType } from '@wordpress/blocks';
import {
	BlockControls,
	InspectorControls,
	InnerBlocks,
	store as blockEditorStore,
	useBlockProps,
} from '@wordpress/block-editor';
import {
	Button,
	Dropdown,
	MenuGroup,
	MenuItem,
	Notice,
	PanelBody,
	SelectControl,
	Modal,
	ToolbarButton,
	ToolbarGroup,
	ToggleControl,
} from '@wordpress/components';
import { useDispatch, useRegistry, useSelect } from '@wordpress/data';
import { useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { fetchStats, reevaluateExperiment } from '../../api';
import {
	equalizeWeights,
	getDefaultPreviewQueryKey,
	getVariantKeys,
	getVariantLabel,
	normalizeWeights,
	normalizeExperimentLabel,
	sanitizeWinnerSnapshot,
	sanitizeKey,
} from '../../lib/experiment';
import { generateBlockInstanceId, generateExperimentId } from '../../lib/ids';
import {
	editorLocale,
	formatRuntimeLabel,
	variantName,
} from '../../lib/runtime-label';
import type {
	AbTestExperimentAttributes,
	AbTestWinnerEvaluationSnapshot,
	FrontRenderMode,
	StickyScope,
	VariantCount,
	VariantKey,
	WinnerMode,
} from '../../types';
import {
	createExperimentAttributeUpdater,
	getExperimentValidationState,
	sanitizeParentAttributes,
} from './validators';
import { getDuplicateAttributes, getExperimentRepair } from './identity';
import type { AbTestBlockStatsResponse } from '../../api-types';
import { checkSetup } from './setup-checks';
import { reportValidationMessage } from './report-errors';
import { editorUiStore } from './editor-ui-store';
import type { EditorPreviewMode } from './editor-ui-store';
import type {
	BlockRecord,
	SelectedCtaTarget,
	VariantStructureSyncFeedback,
	StarterTemplateId,
	VariantCompareSummary,
} from './editor-types';
import {
	getStarterTemplateOptions,
	createStarterTemplateBlocks,
	createPrimaryCtaButtonsBlock,
} from './templates';
import { DEFAULT_EXPERIMENT_LABEL } from '../../lib/defaults';
import {
	buttonText,
	isStarterTemplateSeedState,
	readButtonTest,
	templateButtonIds,
	type ButtonLabels,
} from './quick-start';
import { QuickStartPanel, SetupGuide } from './quick-start-panel';
import {
	getLatestStatsUpdatedAt,
	getWinnerPreviewState,
	getPreviewSummary,
	getAssignmentPreviewText,
	getWinnerStateText,
	getAssignmentSourceText,
	getWinnerModeText,
	getCurrentWinnerSummary,
	formatOptionalTimestamp,
	getWinnerThresholdProgress,
	createWinnerSnapshotFromReevaluateResponse,
	getStickyBehaviorText,
	getFrontEndOutputText,
	getRuntimeLabelSource,
	ResultsTable,
	renderStatsCard,
	formatCtrPercentage,
} from './results';
import { getVariantCompareSummary, getVariantCompareCards } from './comparison';
import {
	analyzeVariantCta,
	getTrackingCtaSummaryText,
	getTrackingCanvasBadgeText,
	collectPrimaryCtaTargets,
	hasClassNameToken,
	toggleClassNameToken,
} from './cta';
import {
	getVariantStructureIssue,
	getVariantStructureRepairNote,
	cloneInnerBlocks,
	syncVariantBlockTree,
	getVariantStructureStatuses,
	formatVariantLabels,
	getVariantStructureDriftSummary,
	getVariantStructureCanvasNoticeText,
} from './structure';

const ALLOWED_BLOCKS = [ 'abtest-block/variant' ];
const VARIANT_LOCK = {
	move: true,
	remove: true,
} as const;
function haveSameWeights(
	left: Partial< AbTestExperimentAttributes[ 'weights' ] > | undefined,
	right: Partial< AbTestExperimentAttributes[ 'weights' ] > | undefined,
	variantCount: VariantCount
) {
	return getVariantKeys( variantCount ).every(
		( key ) =>
			Number( left?.[ key ] ?? 0 ) === Number( right?.[ key ] ?? 0 )
	);
}

function isVariantKeyValue( value: unknown ): value is VariantKey {
	return value === 'a' || value === 'b' || value === 'c';
}

function createVariantBlock( variantKey: VariantKey ) {
	return createBlock(
		'abtest-block/variant',
		{
			lock: VARIANT_LOCK,
			variantKey,
			variantLabel: getVariantLabel( variantKey ),
		} as Record< string, unknown >,
		[
			createBlock( 'core/paragraph', {
				placeholder: sprintf(
					/* translators: %s: variant label */
					__( 'Add content for Variant %s', 'wptypia-ab-test-block' ),
					variantKey.toUpperCase()
				),
			} ),
		]
	);
}

export default function Edit( {
	attributes,
	clientId,
	setAttributes,
}: {
	attributes: Partial< AbTestExperimentAttributes >;
	clientId: string;
	setAttributes: ( attrs: Partial< AbTestExperimentAttributes > ) => void;
} ) {
	const registry = useRegistry();
	const [ previewMode, setPreviewMode ] =
		useState< EditorPreviewMode >( 'traffic' );
	const [ lastTrafficVariantKey, setLastTrafficVariantKey ] =
		useState< VariantKey >( 'a' );
	const [ showAssignmentLabel, setShowAssignmentLabel ] = useState( true );
	const [ showWinnerState, setShowWinnerState ] = useState( true );
	const [ enableQueryPreviewHints, setEnableQueryPreviewHints ] =
		useState( true );
	const [ isEditingExperimentId, setIsEditingExperimentId ] =
		useState( false );
	const [ copyExperimentIdStatus, setCopyExperimentIdStatus ] = useState<
		'idle' | 'copied' | 'error'
	>( 'idle' );
	const [ lastSelectedCtaTarget, setLastSelectedCtaTarget ] = useState<
		SelectedCtaTarget | undefined
	>();
	const [ structureRepairNote, setStructureRepairNote ] = useState<
		string | undefined
	>();
	const [ variantStructureFeedback, setVariantStructureFeedback ] = useState<
		VariantStructureSyncFeedback | undefined
	>();
	const [ isDiagnosticsPanelOpen, setIsDiagnosticsPanelOpen ] =
		useState( false );
	const [ isVariantStructurePanelOpen, setIsVariantStructurePanelOpen ] =
		useState( false );
	const [ winnerEvaluationOverride, setWinnerEvaluationOverride ] = useState<
		AbTestWinnerEvaluationSnapshot | undefined
	>();
	const [ isReevaluatingWinner, setIsReevaluatingWinner ] = useState( false );
	const [ winnerControlError, setWinnerControlError ] = useState<
		string | undefined
	>();
	const [ stats, setStats ] = useState<
		AbTestBlockStatsResponse | undefined
	>();
	const [ isStatsLoading, setIsStatsLoading ] = useState( false );
	const [ statsError, setStatsError ] = useState< string | undefined >();
	const [ statsRefreshToken, setStatsRefreshToken ] = useState( 0 );
	const diagnosticsPanelRef = useRef< HTMLDivElement | null >( null );
	const variantStructurePanelRef = useRef< HTMLDivElement | null >( null );
	const repair = useSelect(
		( select: any ) =>
			getExperimentRepair(
				select( blockEditorStore ).getBlocks(),
				clientId
			),
		[ clientId ]
	);
	const normalizedAttributes = useMemo(
		() => sanitizeParentAttributes( attributes, repair?.nextValue ),
		[ attributes, repair ]
	);
	const {
		innerBlocks,
		postId,
		permalink,
		selectedBlock,
		selectedVariantKey,
		selectedParentId,
		winnerRecord,
	} = useSelect(
		( select: any ) => {
			const editor = select( blockEditorStore );
			const blocks =
				( editor.getBlocks( clientId ) as BlockRecord[] ) || [];
			const postEditor = select( 'core/editor' );
			const meta = ( postEditor?.getEditedPostAttribute?.( 'meta' ) ??
				{} ) as Record< string, unknown >;
			const nextPostId = Number(
				postEditor?.getCurrentPostId?.() ??
					postEditor?.getEditedPostAttribute?.( 'id' ) ??
					0
			);
			const winnerStateMap = meta._ab_test_block_winner_state as
				| Record< string, unknown >
				| undefined;
			const nextSelectedBlockClientId =
				editor.getSelectedBlockClientId() as string | undefined;
			let nextSelectedVariantKey: VariantKey | undefined;
			const parent = blocks.find(
				( child ) =>
					child.clientId === nextSelectedBlockClientId ||
					editor.hasSelectedInnerBlock( child.clientId, true )
			);
			if ( isVariantKeyValue( parent?.attributes.variantKey ) ) {
				nextSelectedVariantKey = parent.attributes.variantKey;
			}
			return {
				innerBlocks: blocks,
				permalink:
					postEditor?.getEditedPostAttribute?.( 'status' ) ===
					'publish'
						? ( postEditor.getPermalink?.() as string | undefined )
						: undefined,
				postId: Number.isNaN( nextPostId ) ? 0 : nextPostId,
				selectedBlock:
					parent &&
					nextSelectedBlockClientId &&
					nextSelectedBlockClientId !== parent.clientId
						? ( editor.getBlock(
								nextSelectedBlockClientId
						  ) as BlockRecord )
						: undefined,
				selectedVariantKey: nextSelectedVariantKey,
				selectedParentId: parent?.clientId,
				winnerRecord: winnerStateMap?.[
					normalizedAttributes.blockInstanceId
				] as Partial< AbTestWinnerEvaluationSnapshot > | undefined,
			};
		},
		[ clientId, normalizedAttributes.blockInstanceId ]
	);
	const selectedCtaTarget = useMemo( () => {
		if ( ! selectedBlock || ! selectedParentId || ! selectedVariantKey ) {
			return undefined;
		}
		return {
			blockName: selectedBlock.name ?? '',
			className:
				typeof selectedBlock.attributes.className === 'string'
					? selectedBlock.attributes.className
					: undefined,
			clientId: selectedBlock.clientId,
			label:
				selectedBlock.name ??
				__( 'Selected block', 'wptypia-ab-test-block' ),
			variantClientId: selectedParentId,
			variantKey: selectedVariantKey,
		};
	}, [ selectedBlock, selectedParentId, selectedVariantKey ] );
	const storedWinnerEvaluation = useMemo(
		() =>
			sanitizeWinnerSnapshot(
				winnerRecord,
				normalizedAttributes.variantCount
			),
		[ winnerRecord, normalizedAttributes.variantCount ]
	);
	const { replaceInnerBlocks, selectBlock, updateBlockAttributes } =
		useDispatch( blockEditorStore as never ) as {
			replaceInnerBlocks: (
				rootClientId: string,
				blocks: unknown[],
				updateSelection?: boolean
			) => void;
			selectBlock: ( clientId: string ) => void;
			updateBlockAttributes: (
				targetClientId: string | string[],
				attributes: Record< string, unknown >,
				options?: { uniqueByBlock: boolean }
			) => void;
		};
	const { clearUi, setUi } = useDispatch( editorUiStore as never ) as {
		clearUi: ( parentClientId: string ) => void;
		setUi: (
			parentClientId: string,
			value: {
				previewMode?: EditorPreviewMode;
				trafficVariantKey?: VariantKey;
				visibleVariantKey?: VariantKey;
			}
		) => void;
	};
	const variantKeys = useMemo(
		() => getVariantKeys( normalizedAttributes.variantCount ),
		[ normalizedAttributes.variantCount ]
	);
	const [ showSetupGuide, setShowSetupGuide ] = useState( false );
	const [ showResults, setShowResults ] = useState( false );
	const [ confirmRemoval, setConfirmRemoval ] = useState( false );
	const effectiveWinnerEvaluation =
		winnerEvaluationOverride ?? storedWinnerEvaluation;
	// Display the localized default without rewriting saved content when the editor changes language.
	const displayLabel =
		normalizedAttributes.experimentLabel === 'Experiment'
			? __( 'Experiment', 'wptypia-ab-test-block' )
			: normalizedAttributes.experimentLabel;
	const innerBlockByVariant = useMemo(
		() =>
			new Map< VariantKey, BlockRecord >(
				innerBlocks.flatMap( ( block ) => {
					const { variantKey } = block.attributes;

					return isVariantKeyValue( variantKey )
						? ( [ [ variantKey, block ] ] as const )
						: [];
				} )
			),
		[ innerBlocks ]
	);
	const winnerPreviewState = useMemo(
		() =>
			getWinnerPreviewState(
				normalizedAttributes,
				effectiveWinnerEvaluation
			),
		[ effectiveWinnerEvaluation, normalizedAttributes ]
	);
	const activeTrafficVariantKey =
		selectedVariantKey && variantKeys.includes( selectedVariantKey )
			? selectedVariantKey
			: undefined;
	const activePreviewVariantKey =
		previewMode === 'winner'
			? winnerPreviewState.variant ?? lastTrafficVariantKey
			: activeTrafficVariantKey ?? lastTrafficVariantKey;
	const structureSourceVariantKey =
		activeTrafficVariantKey ?? lastTrafficVariantKey;
	const previewSummary = getPreviewSummary(
		normalizedAttributes,
		previewMode,
		activePreviewVariantKey,
		winnerPreviewState
	);
	const winnerStateText = getWinnerStateText(
		normalizedAttributes,
		winnerPreviewState
	);
	const assignmentPreviewText = getAssignmentPreviewText(
		previewMode,
		activePreviewVariantKey,
		winnerPreviewState,
		normalizedAttributes.automaticMetric
	);
	const assignmentSourceText = getAssignmentSourceText(
		normalizedAttributes,
		previewMode,
		winnerPreviewState
	);
	const runtimeLabelSource = getRuntimeLabelSource(
		normalizedAttributes,
		previewMode,
		winnerPreviewState
	);
	const trackingPanelCtaTarget =
		selectedCtaTarget ??
		( lastSelectedCtaTarget?.variantKey === activePreviewVariantKey
			? lastSelectedCtaTarget
			: undefined );
	const selectedCtaBlockType = useMemo(
		() =>
			selectedCtaTarget
				? getBlockType( selectedCtaTarget.blockName )
				: undefined,
		[ selectedCtaTarget ]
	);
	const trackingPanelCtaBlockType = useMemo(
		() =>
			trackingPanelCtaTarget
				? getBlockType( trackingPanelCtaTarget.blockName )
				: undefined,
		[ trackingPanelCtaTarget ]
	);
	const canManageSelectedPrimaryCta = Boolean(
		selectedCtaTarget &&
			selectedCtaBlockType &&
			selectedCtaBlockType.supports?.className !== false
	);
	const canManageTrackingPanelPrimaryCta = Boolean(
		trackingPanelCtaTarget &&
			trackingPanelCtaBlockType &&
			trackingPanelCtaBlockType.supports?.className !== false
	);
	const trackingPanelPrimaryCtaLabel =
		trackingPanelCtaBlockType?.title?.toString() ??
		trackingPanelCtaTarget?.label ??
		__( 'Selected block', 'wptypia-ab-test-block' );
	const isSelectedPrimaryCta =
		canManageSelectedPrimaryCta &&
		hasClassNameToken( selectedCtaTarget?.className, 'abtest-cta' );
	const isTrackingPanelPrimaryCta =
		canManageTrackingPanelPrimaryCta &&
		hasClassNameToken( trackingPanelCtaTarget?.className, 'abtest-cta' );
	const currentResolvedWinnerVariantKey =
		winnerPreviewState.variant &&
		variantKeys.includes( winnerPreviewState.variant )
			? winnerPreviewState.variant
			: undefined;
	const variantStructureStatuses = useMemo(
		() =>
			getVariantStructureStatuses(
				structureSourceVariantKey,
				variantKeys,
				innerBlockByVariant
			),
		[ innerBlockByVariant, structureSourceVariantKey, variantKeys ]
	);
	const driftedVariantKeys = variantStructureStatuses
		.filter( ( status ) => ! status.matches )
		.map( ( status ) => status.variantKey );
	const hasVariantStructureDrift = driftedVariantKeys.length > 0;
	const variantStructureSummaryText = hasVariantStructureDrift
		? getVariantStructureDriftSummary(
				driftedVariantKeys,
				structureSourceVariantKey
		  )
		: __(
				'All variants match the active structure.',
				'wptypia-ab-test-block'
		  );
	const starterTemplateOptions = useMemo(
		() => getStarterTemplateOptions(),
		[]
	);
	const canApplyStarterTemplates = useMemo(
		() =>
			variantKeys.every(
				( variantKey ) =>
					innerBlockByVariant.has( variantKey ) &&
					isStarterTemplateSeedState(
						innerBlockByVariant.get( variantKey )?.innerBlocks ?? []
					)
			),
		[ innerBlockByVariant, variantKeys ]
	);
	const sampleIds = useMemo(
		() => templateButtonIds( innerBlocks ),
		[ innerBlocks ]
	);
	const buttonTest = useMemo(
		() => readButtonTest( variantKeys, innerBlockByVariant ),
		[ variantKeys, innerBlockByVariant ]
	);
	const compareVariantSummaryByKey = useMemo(
		() =>
			new Map< VariantKey, VariantCompareSummary >(
				variantKeys.map( ( variantKey ) => [
					variantKey,
					getVariantCompareSummary( {
						attributes: normalizedAttributes,
						baselineVariantKey: structureSourceVariantKey,
						blocks:
							innerBlockByVariant.get( variantKey )
								?.innerBlocks ?? [],
						previewMode,
						variantKey,
						winnerPreviewState,
					} ),
				] )
			),
		[
			innerBlockByVariant,
			normalizedAttributes,
			previewMode,
			structureSourceVariantKey,
			variantKeys,
			winnerPreviewState,
		]
	);
	const compareVariantCards = useMemo(
		() =>
			getVariantCompareCards(
				structureSourceVariantKey,
				variantKeys,
				compareVariantSummaryByKey,
				variantStructureStatuses
			),
		[
			compareVariantSummaryByKey,
			structureSourceVariantKey,
			variantKeys,
			variantStructureStatuses,
		]
	);
	const issues = useMemo(
		() =>
			checkSetup(
				normalizedAttributes,
				innerBlockByVariant,
				( children ) => analyzeVariantCta( children ).status !== 'none'
			),
		[ normalizedAttributes, innerBlockByVariant ]
	);
	const allComparedVariantsMatch = compareVariantCards
		.filter( ( card ) => ! card.isBaseline )
		.every( ( card ) => card.matchesBaseline );
	const activeVariantCtaAnalysis = useMemo(
		() =>
			analyzeVariantCta(
				innerBlockByVariant.get( activePreviewVariantKey )
					?.innerBlocks ?? []
			),
		[ activePreviewVariantKey, innerBlockByVariant ]
	);
	const trackingCtaSummaryText = getTrackingCtaSummaryText(
		activePreviewVariantKey,
		activeVariantCtaAnalysis,
		normalizedAttributes.trackClicks
	);
	const trackingCanvasBadgeText = getTrackingCanvasBadgeText(
		activePreviewVariantKey,
		activeVariantCtaAnalysis,
		normalizedAttributes.trackClicks
	);
	const automaticWinnerReasonSummary = getWinnerStateText(
		normalizedAttributes,
		winnerPreviewState
	);
	const automaticWinnerModeText = getWinnerModeText(
		normalizedAttributes.winnerMode
	);
	const automaticWinnerText = getCurrentWinnerSummary(
		normalizedAttributes,
		winnerPreviewState
	);
	const automaticWinnerEvaluatedText = formatOptionalTimestamp(
		effectiveWinnerEvaluation.evaluatedAt
	);
	const useConversions =
		normalizedAttributes.automaticMetric === 'conversion';
	const minimumSuccesses = useConversions
		? normalizedAttributes.minimumConversionsPerVariant
		: normalizedAttributes.minimumClicksPerVariant;
	const automaticWinnerProgress = getWinnerThresholdProgress(
		variantKeys,
		stats?.instance,
		effectiveWinnerEvaluation,
		normalizedAttributes.minimumImpressionsPerVariant,
		minimumSuccesses,
		normalizedAttributes.minimumActiveDays,
		stats?.report,
		useConversions
	);
	const canUseCandidateAsManualWinner =
		normalizedAttributes.winnerMode === 'automatic' &&
		winnerPreviewState.status === 'candidate' &&
		Boolean( winnerPreviewState.variant );
	const canReturnToAutomaticWinner =
		normalizedAttributes.winnerMode === 'manual' &&
		Boolean( normalizedAttributes.manualWinner );
	const updateAttribute = useMemo(
		() =>
			createExperimentAttributeUpdater(
				normalizedAttributes,
				setAttributes
			),
		[ normalizedAttributes, setAttributes ]
	);
	useEffect( () => {
		const nextAttributes: Partial< AbTestExperimentAttributes > = {};
		if ( repair?.reason === 'duplicate' ) {
			updateBlockAttributes(
				clientId,
				getDuplicateAttributes( repair.nextValue )
			);
			return;
		}

		if (
			attributes.blockInstanceId !== normalizedAttributes.blockInstanceId
		) {
			nextAttributes.blockInstanceId =
				normalizedAttributes.blockInstanceId;
		}

		if ( attributes.experimentId !== normalizedAttributes.experimentId ) {
			nextAttributes.experimentId = normalizedAttributes.experimentId;
		}

		if (
			attributes.experimentLabel !== normalizedAttributes.experimentLabel
		) {
			nextAttributes.experimentLabel =
				normalizedAttributes.experimentLabel;
		}

		if (
			attributes.previewQueryKey !== normalizedAttributes.previewQueryKey
		) {
			nextAttributes.previewQueryKey =
				normalizedAttributes.previewQueryKey;
		}

		if ( attributes.stickyScope !== normalizedAttributes.stickyScope ) {
			nextAttributes.stickyScope = normalizedAttributes.stickyScope;
		}

		if (
			attributes.frontRenderMode !== normalizedAttributes.frontRenderMode
		) {
			nextAttributes.frontRenderMode =
				normalizedAttributes.frontRenderMode;
		}

		if (
			attributes.showRuntimeLabel !==
			normalizedAttributes.showRuntimeLabel
		) {
			nextAttributes.showRuntimeLabel =
				normalizedAttributes.showRuntimeLabel;
		}

		if (
			! haveSameWeights(
				attributes.weights,
				normalizedAttributes.weights,
				normalizedAttributes.variantCount
			)
		) {
			nextAttributes.weights = normalizedAttributes.weights;
		}

		if ( attributes.manualWinner !== normalizedAttributes.manualWinner ) {
			nextAttributes.manualWinner = normalizedAttributes.manualWinner;
		}

		if ( Object.keys( nextAttributes ).length > 0 ) {
			updateBlockAttributes( clientId, nextAttributes );
		}
	}, [
		repair,
		attributes.blockInstanceId,
		attributes.experimentId,
		attributes.experimentLabel,
		attributes.frontRenderMode,
		attributes.manualWinner,
		attributes.previewQueryKey,
		attributes.showRuntimeLabel,
		attributes.stickyScope,
		attributes.weights,
		clientId,
		normalizedAttributes.blockInstanceId,
		normalizedAttributes.experimentId,
		normalizedAttributes.experimentLabel,
		normalizedAttributes.frontRenderMode,
		normalizedAttributes.manualWinner,
		normalizedAttributes.previewQueryKey,
		normalizedAttributes.showRuntimeLabel,
		normalizedAttributes.stickyScope,
		normalizedAttributes.variantCount,
		normalizedAttributes.weights,
		updateBlockAttributes,
	] );

	useEffect( () => {
		if ( copyExperimentIdStatus === 'idle' ) {
			return undefined;
		}

		const timeoutId = window.setTimeout( () => {
			setCopyExperimentIdStatus( 'idle' );
		}, 1800 );

		return () => window.clearTimeout( timeoutId );
	}, [ copyExperimentIdStatus ] );

	useEffect( () => {
		setStructureRepairNote( undefined );
	}, [ clientId, normalizedAttributes.blockInstanceId ] );

	useEffect( () => {
		setVariantStructureFeedback( undefined );
	}, [
		structureSourceVariantKey,
		clientId,
		normalizedAttributes.blockInstanceId,
		normalizedAttributes.variantCount,
	] );

	useEffect( () => {
		setWinnerEvaluationOverride( undefined );
		setWinnerControlError( undefined );
		setIsReevaluatingWinner( false );
	}, [
		normalizedAttributes.blockInstanceId,
		normalizedAttributes.evaluationWindowDays,
		normalizedAttributes.experimentId,
		normalizedAttributes.minimumClicksPerVariant,
		normalizedAttributes.minimumConversionsPerVariant,
		normalizedAttributes.automaticMetric,
		normalizedAttributes.minimumImpressionsPerVariant,
		normalizedAttributes.variantCount,
	] );

	useEffect( () => {
		if ( selectedCtaTarget ) {
			setLastSelectedCtaTarget( selectedCtaTarget );
		}
	}, [ selectedCtaTarget ] );

	useEffect( () => {
		setLastSelectedCtaTarget( undefined );
	}, [ clientId, normalizedAttributes.blockInstanceId ] );

	useEffect( () => {
		if ( ! isDiagnosticsPanelOpen ) {
			return undefined;
		}

		const timeoutId = window.setTimeout( () => {
			diagnosticsPanelRef.current?.scrollIntoView( {
				block: 'nearest',
			} );
		}, 80 );

		return () => window.clearTimeout( timeoutId );
	}, [ isDiagnosticsPanelOpen ] );

	useEffect( () => {
		if ( ! isVariantStructurePanelOpen ) {
			return undefined;
		}

		const timeoutId = window.setTimeout( () => {
			variantStructurePanelRef.current?.scrollIntoView( {
				block: 'nearest',
			} );
		}, 80 );

		return () => window.clearTimeout( timeoutId );
	}, [ isVariantStructurePanelOpen ] );

	useEffect( () => {
		const desiredBlocks = variantKeys.map( ( key ) => {
			const existingBlock = innerBlockByVariant.get( key );
			if ( existingBlock ) {
				return existingBlock;
			}

			return createVariantBlock( key ) as unknown as BlockRecord;
		} );
		const needsSync =
			desiredBlocks.length !== innerBlocks.length ||
			desiredBlocks.some(
				( block, index ) =>
					innerBlocks[ index ]?.clientId !== block.clientId
			);
		const variantStructureIssue = getVariantStructureIssue(
			innerBlocks,
			variantKeys
		);

		if (
			needsSync &&
			innerBlocks.length > 0 &&
			normalizedAttributes.frontRenderMode === 'dom-prune' &&
			variantStructureIssue
		) {
			setStructureRepairNote(
				getVariantStructureRepairNote( variantStructureIssue )
			);
		}

		if ( needsSync ) {
			replaceInnerBlocks( clientId, desiredBlocks, false );
		}

		desiredBlocks.forEach( ( block ) => {
			const variantKey = block.attributes.variantKey;

			if ( ! isVariantKeyValue( variantKey ) ) {
				return;
			}

			const lock = block.attributes.lock;
			const nextVariantLabel = getVariantLabel( variantKey );
			const nextBlockAttributes: Record< string, unknown > = {};

			if ( block.attributes.variantLabel !== nextVariantLabel ) {
				nextBlockAttributes.variantLabel = nextVariantLabel;
			}

			if ( lock?.move !== true || lock?.remove !== true ) {
				nextBlockAttributes.lock = VARIANT_LOCK;
			}

			if ( Object.keys( nextBlockAttributes ).length > 0 ) {
				updateBlockAttributes( block.clientId, nextBlockAttributes );
			}
		} );
	}, [
		clientId,
		innerBlockByVariant,
		innerBlocks,
		normalizedAttributes.frontRenderMode,
		replaceInnerBlocks,
		updateBlockAttributes,
		variantKeys,
	] );

	useEffect( () => {
		if (
			previewMode === 'traffic' &&
			activeTrafficVariantKey &&
			activeTrafficVariantKey !== lastTrafficVariantKey
		) {
			setLastTrafficVariantKey( activeTrafficVariantKey );
		}
	}, [ activeTrafficVariantKey, lastTrafficVariantKey, previewMode ] );

	useEffect( () => {
		if ( variantKeys.includes( lastTrafficVariantKey ) ) {
			return;
		}

		setLastTrafficVariantKey( variantKeys[ 0 ] );
	}, [ lastTrafficVariantKey, variantKeys ] );

	useEffect( () => {
		setUi( clientId, {
			previewMode,
			trafficVariantKey: lastTrafficVariantKey,
			visibleVariantKey: activePreviewVariantKey,
		} );
	}, [
		activePreviewVariantKey,
		clientId,
		lastTrafficVariantKey,
		previewMode,
		setUi,
	] );

	useEffect( () => () => clearUi( clientId ), [ clearUi, clientId ] );

	useEffect( () => {
		if ( postId <= 0 ) {
			setStats( undefined );
			setStatsError( undefined );
			setIsStatsLoading( false );
			return;
		}

		let isCurrent = true;

		setIsStatsLoading( true );
		setStatsError( undefined );

		void fetchStats( {
			blockInstanceId: normalizedAttributes.blockInstanceId,
			evaluationWindowDays: normalizedAttributes.evaluationWindowDays,
			experimentId: normalizedAttributes.experimentId,
			postId,
			variantCount: normalizedAttributes.variantCount,
		} )
			.then( ( result ) => {
				if ( ! isCurrent ) {
					return;
				}

				if ( ! result.isValid || ! result.data ) {
					setStats( undefined );
					setStatsError( reportValidationMessage( result ) );
					return;
				}

				setStats( result.data );
			} )
			.catch( () => {
				if ( ! isCurrent ) {
					return;
				}

				setStats( undefined );
				setStatsError(
					__( 'Unable to load stats.', 'wptypia-ab-test-block' )
				);
			} )
			.finally( () => {
				if ( isCurrent ) {
					setIsStatsLoading( false );
				}
			} );

		return () => {
			isCurrent = false;
		};
	}, [
		normalizedAttributes.blockInstanceId,
		normalizedAttributes.evaluationWindowDays,
		normalizedAttributes.experimentId,
		normalizedAttributes.variantCount,
		normalizedAttributes.automaticMetric,
		postId,
		statsRefreshToken,
	] );

	function updateNumberAttribute(
		key:
			| 'minimumClicksPerVariant'
			| 'minimumConversionsPerVariant'
			| 'minimumActiveDays'
			| 'minimumImpressionsPerVariant'
			| 'evaluationWindowDays',
		value: string
	) {
		const parsed = Number.parseInt( value, 10 );
		const limits = {
			evaluationWindowDays: 365,
			minimumActiveDays: normalizedAttributes.evaluationWindowDays,
			minimumClicksPerVariant: 1000000,
			minimumConversionsPerVariant: 1000000,
			minimumImpressionsPerVariant: 100000000,
		};

		updateAttribute(
			key,
			Number.isNaN( parsed )
				? normalizedAttributes[ key ]
				: Math.min(
						limits[ key ],
						Math.max(
							key === 'evaluationWindowDays' ||
								key === 'minimumActiveDays'
								? 1
								: 0,
							parsed
						)
				  )
		);
	}

	function activateVariantEditor( variantKey: VariantKey ) {
		selectBlock( clientId );
		setPreviewMode( 'traffic' );
		setLastTrafficVariantKey( variantKey );
	}

	function setVariantCount(
		nextCount: VariantCount,
		preferredTrafficVariantKey?: VariantKey,
		confirmed = false
	) {
		if ( nextCount === normalizedAttributes.variantCount ) {
			return;
		}
		const third = innerBlockByVariant.get( 'c' )?.innerBlocks ?? [];
		if (
			nextCount === 2 &&
			! confirmed &&
			third.length &&
			! isStarterTemplateSeedState( third )
		) {
			setConfirmRemoval( true );
			return;
		}
		selectBlock( clientId );
		const nextWeights =
			nextCount === 3
				? equalizeWeights( nextCount )
				: normalizeWeights( normalizedAttributes.weights, nextCount );
		const nextVariantKeys = getVariantKeys( nextCount );
		let nextTrafficVariantKey = nextVariantKeys[ 0 ];

		if (
			preferredTrafficVariantKey &&
			nextVariantKeys.includes( preferredTrafficVariantKey )
		) {
			nextTrafficVariantKey = preferredTrafficVariantKey;
		} else if ( nextVariantKeys.includes( lastTrafficVariantKey ) ) {
			nextTrafficVariantKey = lastTrafficVariantKey;
		}
		const nextAttributes: Partial< AbTestExperimentAttributes > = {
			variantCount: nextCount,
			weights: nextWeights,
		};

		if (
			normalizedAttributes.manualWinner &&
			! nextVariantKeys.includes( normalizedAttributes.manualWinner )
		) {
			nextAttributes.manualWinner = nextVariantKeys[ 0 ];
		}

		setPreviewMode( 'traffic' );
		setLastTrafficVariantKey( nextTrafficVariantKey );
		setAttributes( nextAttributes );
	}

	function previewTrafficMode() {
		setPreviewMode( 'traffic' );
	}

	function previewWinnerMode() {
		setPreviewMode( 'winner' );
	}

	function finishSetup() {
		setPreviewMode( 'traffic' );
		setLastTrafficVariantKey( 'a' );
		selectBlock( clientId );
		setShowSetupGuide( true );
	}

	function buttonTestLabel( labels: ButtonLabels ) {
		return normalizeExperimentLabel(
			variantKeys.map( ( key ) => labels[ key ].trim() ).join( ' / ' )
		);
	}

	function applyButtonTest( labels: ButtonLabels, url: string ) {
		if ( sampleIds.length ) {
			updateBlockAttributes( sampleIds, { url } );
			finishSetup();
			return;
		}
		if (
			( ! canApplyStarterTemplates && ! buttonTest ) ||
			innerBlocks.length !== variantKeys.length
		) {
			return;
		}
		// Keep the generated buttons and automatic experiment label in the same undo step.
		registry.batch( () => {
			if ( buttonTest ) {
				// Preserve the original blocks, styles, link settings and markers.
				const changes = Object.fromEntries(
					variantKeys.map( ( key, index ) => [
						buttonTest.ids[ index ],
						{ text: buttonText( labels[ key ] ), url },
					] )
				);
				updateBlockAttributes( buttonTest.ids, changes, {
					uniqueByBlock: true,
				} );
			} else {
				replaceInnerBlocks(
					clientId,
					variantKeys.map( ( key ) => ( {
						...innerBlockByVariant.get( key ),
						innerBlocks: [
							createPrimaryCtaButtonsBlock(
								buttonText( labels[ key ] ),
								url
							),
						],
					} ) ),
					false
				);
			}
			if (
				normalizedAttributes.experimentLabel ===
					DEFAULT_EXPERIMENT_LABEL ||
				( buttonTest &&
					normalizedAttributes.experimentLabel ===
						buttonTestLabel( buttonTest.labels ) )
			) {
				setAttributes( {
					experimentLabel: buttonTestLabel( labels ),
				} );
			}
		} );
		finishSetup();
	}

	function applyStarterTemplate( templateId: StarterTemplateId ) {
		if (
			! canApplyStarterTemplates ||
			innerBlocks.length !== variantKeys.length
		) {
			return;
		}

		registry.batch( () => {
			if (
				! normalizedAttributes.goalKey &&
				( templateId === 'demo' || templateId === 'download' )
			) {
				setAttributes( {
					goalKey:
						templateId === 'demo' ? 'book_demo' : 'guide_download',
					automaticMetric: 'conversion',
				} );
			}
			replaceInnerBlocks(
				clientId,
				variantKeys.map( ( key ) => ( {
					...innerBlockByVariant.get( key ),
					innerBlocks: createStarterTemplateBlocks( templateId, key ),
				} ) ),
				false
			);
		} );

		setPreviewMode( 'traffic' );
		setLastTrafficVariantKey( 'a' );
		selectBlock( clientId );
	}

	const validationState = useMemo(
		() => getExperimentValidationState( normalizedAttributes ),
		[ normalizedAttributes ]
	);
	const validationErrors = validationState.errorMessages;
	const queryPreviewHint = sprintf(
		/* translators: 1: query key, 2: experiment id */
		__(
			'Preview hints: ?%1$s=b or ?abtest=%2$s:b',
			'wptypia-ab-test-block'
		),
		normalizedAttributes.previewQueryKey,
		normalizedAttributes.experimentId
	);
	const hasTrackedStats = Boolean(
		stats?.instance.updatedAt || stats?.experiment.updatedAt
	);
	const latestStatsUpdatedAt = getLatestStatsUpdatedAt( stats );
	const latestStatsUpdatedText = latestStatsUpdatedAt
		? new Date( latestStatsUpdatedAt * 1000 ).toLocaleString(
				editorLocale()
		  )
		: __( 'No tracked events yet', 'wptypia-ab-test-block' );
	const previewModeText =
		previewMode === 'winner'
			? __( 'Winner preview', 'wptypia-ab-test-block' )
			: __( 'Traffic mode', 'wptypia-ab-test-block' );
	const assignmentLabelText = normalizedAttributes.showRuntimeLabel
		? formatRuntimeLabel(
				normalizedAttributes.experimentId,
				activePreviewVariantKey,
				runtimeLabelSource,
				__(
					'Winner preview (no resolved winner yet)',
					'wptypia-ab-test-block'
				)
		  )
		: '';
	const stickyBehaviorText = getStickyBehaviorText( normalizedAttributes );
	const frontEndOutputText = getFrontEndOutputText(
		normalizedAttributes.frontRenderMode
	);

	function changeExperimentId( value: string ) {
		const experimentId = sanitizeKey( value, 191 );
		if (
			! experimentId ||
			experimentId === 'experiment' ||
			experimentId === normalizedAttributes.experimentId
		) {
			return;
		}
		const isDefault =
			normalizedAttributes.previewQueryKey ===
			getDefaultPreviewQueryKey( normalizedAttributes.experimentId );
		setAttributes( {
			blockInstanceId: generateBlockInstanceId(),
			experimentId,
			previewQueryKey: isDefault
				? getDefaultPreviewQueryKey( experimentId )
				: normalizedAttributes.previewQueryKey,
		} );
	}

	function refreshStats() {
		setStatsRefreshToken( ( current ) => current + 1 );
	}

	async function reevaluateWinnerNow() {
		if ( postId <= 0 || isReevaluatingWinner ) {
			return;
		}

		setIsReevaluatingWinner( true );
		setWinnerControlError( undefined );

		try {
			const result = await reevaluateExperiment( {
				blockInstanceId: normalizedAttributes.blockInstanceId,
				evaluationWindowDays: normalizedAttributes.evaluationWindowDays,
				experimentId: normalizedAttributes.experimentId,
				lockWinnerAfterSelection:
					normalizedAttributes.lockWinnerAfterSelection,
				metric: normalizedAttributes.automaticMetric,
				minimumConversionsPerVariant:
					normalizedAttributes.minimumConversionsPerVariant,
				minimumActiveDays: normalizedAttributes.minimumActiveDays,
				minimumClicksPerVariant:
					normalizedAttributes.minimumClicksPerVariant,
				minimumImpressionsPerVariant:
					normalizedAttributes.minimumImpressionsPerVariant,
				postId,
				variantCount: normalizedAttributes.variantCount,
			} );

			if ( ! result.isValid || ! result.data ) {
				setWinnerControlError( reportValidationMessage( result ) );
				return;
			}

			setWinnerEvaluationOverride(
				createWinnerSnapshotFromReevaluateResponse(
					result.data,
					normalizedAttributes.variantCount,
					normalizedAttributes.evaluationWindowDays
				)
			);
			setStats( result.data.stats );
			setStatsError( undefined );
		} catch ( error ) {
			setWinnerControlError(
				typeof error === 'object' &&
					error &&
					'code' in error &&
					error.code === 'ab_test_block_unsaved'
					? __(
							'Save your updated rules before evaluating them.',
							'wptypia-ab-test-block'
					  )
					: __(
							'Unable to reevaluate the automatic winner.',
							'wptypia-ab-test-block'
					  )
			);
		} finally {
			setIsReevaluatingWinner( false );
		}
	}

	function useCandidateAsManualWinner() {
		if ( ! canUseCandidateAsManualWinner || ! winnerPreviewState.variant ) {
			return;
		}

		setWinnerControlError( undefined );
		setAttributes( {
			manualWinner: winnerPreviewState.variant,
			winnerMode: 'manual',
		} );
	}

	function returnToAutomaticWinner() {
		if ( ! canReturnToAutomaticWinner ) {
			return;
		}

		setWinnerControlError( undefined );
		setAttributes( {
			manualWinner: undefined,
			winnerMode: 'automatic',
		} );
	}

	async function handleCopyExperimentId() {
		const didCopy = await copyTextToClipboard(
			normalizedAttributes.experimentId
		);
		setCopyExperimentIdStatus( didCopy ? 'copied' : 'error' );
	}

	function togglePrimaryCta( target: SelectedCtaTarget | undefined ) {
		if ( ! target ) {
			return;
		}

		const variantBlock = innerBlockByVariant.get( target.variantKey );

		if ( ! variantBlock ) {
			return;
		}

		const variantInnerBlocks = Array.isArray( variantBlock.innerBlocks )
			? variantBlock.innerBlocks
			: [];
		const managedTargets = collectPrimaryCtaTargets( variantInnerBlocks );
		const shouldEnable = ! hasClassNameToken(
			target.className,
			'abtest-cta'
		);

		managedTargets.forEach( ( managedTarget ) => {
			const isTargetBlock = managedTarget.clientId === target.clientId;
			const nextClassName = toggleClassNameToken(
				managedTarget.className,
				'abtest-cta',
				shouldEnable && isTargetBlock
			);
			const currentClassName = managedTarget.className ?? '';

			if ( nextClassName === currentClassName ) {
				return;
			}

			updateBlockAttributes( managedTarget.clientId, {
				className: nextClassName,
			} );
		} );
	}

	function startNewExperiment() {
		const { nextBlockInstanceId, nextExperimentId, nextPreviewQueryKey } =
			createFreshExperimentIdentity( normalizedAttributes );

		setPreviewMode( 'traffic' );
		setLastTrafficVariantKey( activePreviewVariantKey );
		selectBlock( clientId );
		setAttributes( {
			blockInstanceId: nextBlockInstanceId,
			runState: 'running',
			startUTC: undefined,
			endUTC: undefined,
			experimentId: nextExperimentId,
			manualWinner: undefined,
			previewQueryKey: nextPreviewQueryKey,
			winnerMode:
				normalizedAttributes.winnerMode === 'manual'
					? 'off'
					: normalizedAttributes.winnerMode,
		} );
	}

	function useCurrentWinnerAsNewBaseline() {
		if ( ! currentResolvedWinnerVariantKey ) {
			return;
		}

		const winnerVariantBlock = innerBlockByVariant.get(
			currentResolvedWinnerVariantKey
		);

		if ( ! winnerVariantBlock ) {
			return;
		}

		const sourceInnerBlocks = Array.isArray(
			winnerVariantBlock.innerBlocks
		)
			? winnerVariantBlock.innerBlocks
			: [];
		variantKeys.forEach( ( variantKey ) => {
			const targetVariantBlock = innerBlockByVariant.get( variantKey );

			if (
				! targetVariantBlock ||
				variantKey === currentResolvedWinnerVariantKey
			) {
				return;
			}

			replaceInnerBlocks(
				targetVariantBlock.clientId,
				cloneInnerBlocks( sourceInnerBlocks ) as unknown[],
				false
			);
		} );

		const { nextBlockInstanceId, nextExperimentId, nextPreviewQueryKey } =
			createFreshExperimentIdentity( normalizedAttributes );

		setPreviewMode( 'traffic' );
		setLastTrafficVariantKey( currentResolvedWinnerVariantKey );
		selectBlock( clientId );
		setAttributes( {
			blockInstanceId: nextBlockInstanceId,
			runState: 'running',
			startUTC: undefined,
			endUTC: undefined,
			experimentId: nextExperimentId,
			manualWinner: undefined,
			previewQueryKey: nextPreviewQueryKey,
			weights: equalizeWeights( normalizedAttributes.variantCount ),
			winnerMode: 'off',
		} );
	}

	function copyActiveVariantTo( targetVariantKey: VariantKey ) {
		if ( targetVariantKey === activePreviewVariantKey ) {
			return;
		}

		const sourceVariantBlock = innerBlockByVariant.get(
			activePreviewVariantKey
		);
		const targetVariantBlock = innerBlockByVariant.get( targetVariantKey );

		if ( ! sourceVariantBlock || ! targetVariantBlock ) {
			return;
		}

		replaceInnerBlocks(
			targetVariantBlock.clientId,
			cloneInnerBlocks(
				sourceVariantBlock.innerBlocks ?? []
			) as unknown[],
			false
		);
		selectBlock( clientId );
	}

	function syncStructureFromActiveVariant() {
		const sourceVariantBlock = innerBlockByVariant.get(
			structureSourceVariantKey
		);

		if ( ! sourceVariantBlock ) {
			setVariantStructureFeedback( {
				kind: 'warning',
				message: __(
					'Could not find the active variant to use as the structure source.',
					'wptypia-ab-test-block'
				),
			} );
			return;
		}

		const sourceInnerBlocks = Array.isArray(
			sourceVariantBlock.innerBlocks
		)
			? sourceVariantBlock.innerBlocks
			: [];
		const changedTargets: VariantKey[] = [];
		const missingTargets: VariantKey[] = [];

		variantKeys
			.filter(
				( variantKey ) => variantKey !== structureSourceVariantKey
			)
			.forEach( ( targetVariantKey ) => {
				const targetVariantBlock =
					innerBlockByVariant.get( targetVariantKey );

				if ( ! targetVariantBlock ) {
					missingTargets.push( targetVariantKey );
					return;
				}

				const targetInnerBlocks = Array.isArray(
					targetVariantBlock.innerBlocks
				)
					? targetVariantBlock.innerBlocks
					: [];
				const syncResult = syncVariantBlockTree(
					sourceInnerBlocks,
					targetInnerBlocks
				);

				if ( ! syncResult.changed ) {
					return;
				}

				replaceInnerBlocks(
					targetVariantBlock.clientId,
					syncResult.blocks as unknown[],
					false
				);
				changedTargets.push( targetVariantKey );
			} );

		if ( missingTargets.length > 0 ) {
			setVariantStructureFeedback( {
				kind: 'warning',
				message: sprintf(
					/* translators: %s: missing variant labels */
					__(
						'Could not sync structure because %s is missing from the editor tree.',
						'wptypia-ab-test-block'
					),
					formatVariantLabels( missingTargets )
				),
			} );
			return;
		}

		if ( changedTargets.length === 0 ) {
			setVariantStructureFeedback( {
				kind: 'success',
				message: __(
					'No structural differences found.',
					'wptypia-ab-test-block'
				),
			} );
			return;
		}

		setVariantStructureFeedback( {
			kind: 'success',
			message: sprintf(
				/* translators: %s: target variants */
				__( 'Synced structure to %s.', 'wptypia-ab-test-block' ),
				formatVariantLabels( changedTargets )
			),
		} );
		selectBlock( clientId );
	}

	function swapPrimaryVariants() {
		if ( normalizedAttributes.variantCount !== 2 ) {
			return;
		}

		const variantABlock = innerBlockByVariant.get( 'a' );
		const variantBBlock = innerBlockByVariant.get( 'b' );

		if ( ! variantABlock || ! variantBBlock ) {
			return;
		}

		const variantABlocks = cloneInnerBlocks(
			variantABlock.innerBlocks ?? []
		);
		const variantBBlocks = cloneInnerBlocks(
			variantBBlock.innerBlocks ?? []
		);

		replaceInnerBlocks(
			variantABlock.clientId,
			variantBBlocks as unknown[],
			false
		);
		replaceInnerBlocks(
			variantBBlock.clientId,
			variantABlocks as unknown[],
			false
		);
		selectBlock( clientId );
	}

	function openDiagnosticsPanel( onClose?: () => void ) {
		setIsDiagnosticsPanelOpen( true );
		onClose?.();
	}

	function openVariantStructurePanel( onClose?: () => void ) {
		setIsVariantStructurePanelOpen( true );
		onClose?.();
	}

	return (
		<>
			{ confirmRemoval && (
				<Modal
					title={ __( 'Remove Variant C?', 'wptypia-ab-test-block' ) }
					onRequestClose={ () => setConfirmRemoval( false ) }
				>
					<p>
						{ __(
							'This removes the blocks inside C. Existing analytics will stay in the database.',
							'wptypia-ab-test-block'
						) }
					</p>
					<div className="wp-block-abtest-block-test__panel-actions">
						<Button
							variant="secondary"
							onClick={ () => setConfirmRemoval( false ) }
						>
							{ __( 'Keep C', 'wptypia-ab-test-block' ) }
						</Button>
						<Button
							isDestructive
							variant="primary"
							onClick={ () => {
								setConfirmRemoval( false );
								setVariantCount( 2, 'b', true );
							} }
						>
							{ __( 'Remove C', 'wptypia-ab-test-block' ) }
						</Button>
					</div>
				</Modal>
			) }
			<BlockControls>
				<ToolbarGroup>
					{ variantKeys.map( ( variantKey ) => (
						<ToolbarButton
							key={ variantKey }
							isPressed={
								activePreviewVariantKey === variantKey &&
								previewMode === 'traffic'
							}
							label={ sprintf(
								/* translators: %s: variant key */
								__(
									'Edit Variant %s',
									'wptypia-ab-test-block'
								),
								variantKey.toUpperCase()
							) }
							aria-label={ sprintf(
								/* translators: %s: variant key */
								__(
									'Edit Variant %s',
									'wptypia-ab-test-block'
								),
								variantKey.toUpperCase()
							) }
							showTooltip
							onClick={ () =>
								activateVariantEditor( variantKey )
							}
						>
							{ variantKey.toUpperCase() }
						</ToolbarButton>
					) ) }
				</ToolbarGroup>
				<ToolbarGroup>
					<ToolbarButton
						isPressed={ previewMode === 'traffic' }
						label={ __(
							'Preview traffic mode',
							'wptypia-ab-test-block'
						) }
						aria-label={ __(
							'Preview traffic mode',
							'wptypia-ab-test-block'
						) }
						showTooltip
						onClick={ previewTrafficMode }
					>
						{ __( 'Traffic', 'wptypia-ab-test-block' ) }
					</ToolbarButton>
					<ToolbarButton
						isPressed={ previewMode === 'winner' }
						label={ __(
							'Preview winner mode',
							'wptypia-ab-test-block'
						) }
						aria-label={ __(
							'Preview winner mode',
							'wptypia-ab-test-block'
						) }
						showTooltip
						onClick={ previewWinnerMode }
					>
						{ __( 'Winner', 'wptypia-ab-test-block' ) }
					</ToolbarButton>
				</ToolbarGroup>
				<ToolbarGroup>
					<ToolbarButton
						isPressed={ normalizedAttributes.showRuntimeLabel }
						label={ __(
							'Toggle assignment label',
							'wptypia-ab-test-block'
						) }
						aria-label={ __(
							'Toggle assignment label',
							'wptypia-ab-test-block'
						) }
						showTooltip
						onClick={ () =>
							updateAttribute(
								'showRuntimeLabel',
								! normalizedAttributes.showRuntimeLabel
							)
						}
					>
						{ __( 'Assignment', 'wptypia-ab-test-block' ) }
					</ToolbarButton>
				</ToolbarGroup>
				{ canManageSelectedPrimaryCta && selectedCtaTarget && (
					<ToolbarGroup>
						<ToolbarButton
							isPressed={ isSelectedPrimaryCta }
							label={ __(
								'Toggle primary CTA',
								'wptypia-ab-test-block'
							) }
							aria-label={
								isSelectedPrimaryCta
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
							onClick={ () =>
								togglePrimaryCta( selectedCtaTarget )
							}
						>
							{ __( 'Primary CTA', 'wptypia-ab-test-block' ) }
						</ToolbarButton>
					</ToolbarGroup>
				) }
				<ToolbarGroup>
					<Dropdown
						className="wp-block-abtest-block-test__toolbar-dropdown"
						contentClassName="wp-block-abtest-block-test__toolbar-dropdown-content"
						popoverProps={ { placement: 'bottom-end' } }
						renderToggle={ ( { isOpen, onToggle } ) => (
							<ToolbarButton
								aria-expanded={ isOpen }
								aria-label={ __(
									'Open quick summary and actions',
									'wptypia-ab-test-block'
								) }
								label={ __(
									'Open quick summary and actions',
									'wptypia-ab-test-block'
								) }
								showTooltip
								onClick={ onToggle }
							>
								{ __( 'More', 'wptypia-ab-test-block' ) }
							</ToolbarButton>
						) }
						renderContent={ ( { onClose } ) => (
							<div className="wp-block-abtest-block-test__toolbar-menu">
								<MenuGroup
									label={ __(
										'Actions',
										'wptypia-ab-test-block'
									) }
								>
									{ normalizedAttributes.variantCount ===
									2 ? (
										<MenuItem
											onClick={ () => {
												setVariantCount( 3, 'c' );
												onClose();
											} }
										>
											{ __(
												'Add C',
												'wptypia-ab-test-block'
											) }
										</MenuItem>
									) : (
										<MenuItem
											onClick={ () => {
												setVariantCount( 2, 'b' );
												onClose();
											} }
										>
											{ __(
												'Remove C',
												'wptypia-ab-test-block'
											) }
										</MenuItem>
									) }
									<MenuItem
										disabled={
											isStatsLoading || postId <= 0
										}
										onClick={ () => {
											refreshStats();
											onClose();
										} }
									>
										{ isStatsLoading
											? __(
													'Refreshing…',
													'wptypia-ab-test-block'
											  )
											: __(
													'Refresh stats',
													'wptypia-ab-test-block'
											  ) }
									</MenuItem>
								</MenuGroup>
								<MenuGroup
									label={ __(
										'Starter templates',
										'wptypia-ab-test-block'
									) }
								>
									{ starterTemplateOptions.map(
										( template ) => (
											<MenuItem
												key={ template.id }
												disabled={
													! canApplyStarterTemplates
												}
												onClick={ () => {
													applyStarterTemplate(
														template.id
													);
													onClose();
												} }
											>
												{ template.label }
											</MenuItem>
										)
									) }
								</MenuGroup>
								<MenuGroup
									label={ __(
										'Variant tools',
										'wptypia-ab-test-block'
									) }
								>
									{ variantKeys
										.filter(
											( variantKey ) =>
												variantKey !==
												activePreviewVariantKey
										)
										.map( ( variantKey ) => (
											<MenuItem
												key={ variantKey }
												onClick={ () => {
													copyActiveVariantTo(
														variantKey
													);
													onClose();
												} }
											>
												{ sprintf(
													/* translators: %s: variant key */
													__(
														'Copy active variant to %s',
														'wptypia-ab-test-block'
													),
													variantName( variantKey )
												) }
											</MenuItem>
										) ) }
									{ normalizedAttributes.variantCount ===
										2 && (
										<MenuItem
											onClick={ () => {
												swapPrimaryVariants();
												onClose();
											} }
										>
											{ __(
												'Swap A and B',
												'wptypia-ab-test-block'
											) }
										</MenuItem>
									) }
								</MenuGroup>
								<div className="wp-block-abtest-block-test__toolbar-info">
									<p className="wp-block-abtest-block-test__toolbar-info-title">
										{ __(
											'Quick summary',
											'wptypia-ab-test-block'
										) }
									</p>
									<dl className="wp-block-abtest-block-test__toolbar-info-grid">
										<div>
											<dt>
												{ __(
													'Experiment label',
													'wptypia-ab-test-block'
												) }
											</dt>
											<dd>{ displayLabel }</dd>
										</div>
										<div>
											<dt>
												{ __(
													'Experiment ID',
													'wptypia-ab-test-block'
												) }
											</dt>
											<dd>
												{
													normalizedAttributes.experimentId
												}
											</dd>
										</div>
										<div>
											<dt>
												{ __(
													'Sticky behavior',
													'wptypia-ab-test-block'
												) }
											</dt>
											<dd>{ stickyBehaviorText }</dd>
										</div>
										<div>
											<dt>
												{ __(
													'Front-end output',
													'wptypia-ab-test-block'
												) }
											</dt>
											<dd>{ frontEndOutputText }</dd>
										</div>
									</dl>
									<Button
										variant="secondary"
										onClick={ () =>
											openDiagnosticsPanel( onClose )
										}
									>
										{ __(
											'Open diagnostics',
											'wptypia-ab-test-block'
										) }
									</Button>
								</div>
							</div>
						) }
					/>
				</ToolbarGroup>
			</BlockControls>
			<InspectorControls>
				<PanelBody title={ __( 'General', 'wptypia-ab-test-block' ) }>
					<DashboardButton />
					<ExperimentField
						label={ __(
							'Experiment label',
							'wptypia-ab-test-block'
						) }
						value={ displayLabel }
						onCommit={ ( value ) =>
							updateAttribute(
								'experimentLabel',
								normalizeExperimentLabel( value )
							)
						}
						help={ __(
							'Readable name shown in the editor and Diagnostics.',
							'wptypia-ab-test-block'
						) }
					/>
					<SelectControl
						label={ __( 'Variant count', 'wptypia-ab-test-block' ) }
						value={
							String( normalizedAttributes.variantCount ) as
								| '2'
								| '3'
						}
						options={ [
							{
								label: __( 'A/B', 'wptypia-ab-test-block' ),
								value: '2',
							},
							{
								label: __( 'A/B/C', 'wptypia-ab-test-block' ),
								value: '3',
							},
						] }
						onChange={ ( value ) =>
							setVariantCount( value === '3' ? 3 : 2 )
						}
					/>
				</PanelBody>
				<TrafficPanel
					attributes={ normalizedAttributes }
					onChange={ ( weights ) => setAttributes( { weights } ) }
				/>
				<PanelBody
					title={
						__( 'Experiment checks', 'wptypia-ab-test-block' ) +
						( issues.length ? ' (' + issues.length + ')' : ' ✓' )
					}
					initialOpen={ false }
				>
					<details className="abtb-help">
						<summary>
							{ __(
								'How to run this test',
								'wptypia-ab-test-block'
							) }
						</summary>
						<SetupGuide goalKey={ normalizedAttributes.goalKey } />
					</details>
					{ issues.length ? (
						<ul className="abtb-checks">
							{ issues.map( ( issue ) => (
								<li key={ ( issue.key ?? '' ) + issue.message }>
									{ issue.key ? (
										<Button
											variant="link"
											onClick={ () =>
												activateVariantEditor(
													issue.key!
												)
											}
										>
											{ variantName( issue.key ) } ·{ ' ' }
											{ issue.message }
										</Button>
									) : (
										issue.message
									) }
								</li>
							) ) }
						</ul>
					) : (
						<p>
							{ __(
								'No setup issues found.',
								'wptypia-ab-test-block'
							) }
						</p>
					) }
					{ normalizedAttributes.frontRenderMode !== 'cache' && (
						<p className="wp-block-abtest-block-test__sidebar-note">
							{ __(
								'Exclude this page from shared caches before testing.',
								'wptypia-ab-test-block'
							) }
						</p>
					) }
				</PanelBody>
				<SamplePlanner config={ normalizedAttributes } />
				<AudiencePanel
					config={ normalizedAttributes }
					update={ setAttributes }
				/>
				<RunPanel
					config={ normalizedAttributes }
					update={ setAttributes }
				/>
				<PanelBody
					title={ __( 'Winning Rules', 'wptypia-ab-test-block' ) }
				>
					<SelectControl
						label={ __( 'Winner mode', 'wptypia-ab-test-block' ) }
						value={ normalizedAttributes.winnerMode }
						options={ [
							{
								label: __( 'Off', 'wptypia-ab-test-block' ),
								value: 'off',
							},
							{
								label: __( 'Manual', 'wptypia-ab-test-block' ),
								value: 'manual',
							},
							{
								label: __(
									'Automatic',
									'wptypia-ab-test-block'
								),
								value: 'automatic',
							},
						] }
						onChange={ ( value ) =>
							setAttributes( {
								winnerMode: value as WinnerMode,
								manualWinner:
									value === 'manual'
										? normalizedAttributes.manualWinner ??
										  variantKeys[ 0 ]
										: undefined,
							} )
						}
					/>
					{ normalizedAttributes.winnerMode === 'manual' && (
						<SelectControl
							label={ __(
								'Manual winner',
								'wptypia-ab-test-block'
							) }
							value={
								normalizedAttributes.manualWinner ??
								variantKeys[ 0 ]
							}
							options={ variantKeys.map( ( key ) => ( {
								label: variantName( key ),
								value: key,
							} ) ) }
							onChange={ ( value ) =>
								setAttributes( {
									manualWinner: value as VariantKey,
								} )
							}
						/>
					) }
					{ normalizedAttributes.winnerMode === 'automatic' && (
						<>
							<p className="wp-block-abtest-block-test__sidebar-note">
								{ __(
									'Each variant must meet all minimums. Overlapping intervals keep the test running. Unlock to keep splitting traffic.',
									'wptypia-ab-test-block'
								) }
							</p>
							{ normalizedAttributes.goalKey && (
								<SelectControl
									label={ __(
										'Winner metric',
										'wptypia-ab-test-block'
									) }
									value={
										normalizedAttributes.automaticMetric
									}
									options={ [
										{
											label: __(
												'CTR',
												'wptypia-ab-test-block'
											),
											value: 'ctr',
										},
										{
											label: __(
												'Conversion rate',
												'wptypia-ab-test-block'
											),
											value: 'conversion',
										},
									] }
									onChange={ ( automaticMetric ) =>
										setAttributes( { automaticMetric } )
									}
								/>
							) }
							{ ( ( ! useConversions &&
								! normalizedAttributes.trackClicks ) ||
								! normalizedAttributes.trackImpressions ) && (
								<Notice
									status="warning"
									isDismissible={ false }
								>
									{ useConversions
										? __(
												'Enable impression tracking to measure conversions.',
												'wptypia-ab-test-block'
										  )
										: __(
												'Turn on both clicks and impressions in Tracking to evaluate automatically.',
												'wptypia-ab-test-block'
										  ) }
								</Notice>
							) }
							<ExperimentField
								label={ __(
									'Minimum impressions per variant',
									'wptypia-ab-test-block'
								) }
								min={ 0 }
								value={ String(
									normalizedAttributes.minimumImpressionsPerVariant
								) }
								onCommit={ ( value ) =>
									updateNumberAttribute(
										'minimumImpressionsPerVariant',
										value
									)
								}
							/>
							<ExperimentField
								label={
									useConversions
										? __(
												'Minimum conversions per variant',
												'wptypia-ab-test-block'
										  )
										: __(
												'Minimum clicks per variant',
												'wptypia-ab-test-block'
										  )
								}
								min={ 0 }
								value={ String( minimumSuccesses ) }
								onCommit={ ( value ) =>
									updateNumberAttribute(
										useConversions
											? 'minimumConversionsPerVariant'
											: 'minimumClicksPerVariant',
										value
									)
								}
							/>
							<ExperimentField
								label={ __(
									'Evaluation window (days)',
									'wptypia-ab-test-block'
								) }
								min={ 1 }
								max={ 365 }
								value={ String(
									normalizedAttributes.evaluationWindowDays
								) }
								onCommit={ ( value ) =>
									updateNumberAttribute(
										'evaluationWindowDays',
										value
									)
								}
							/>
							<ExperimentField
								label={ __(
									'Minimum active days per variant (UTC)',
									'wptypia-ab-test-block'
								) }
								min={ 1 }
								max={
									normalizedAttributes.evaluationWindowDays
								}
								value={ String(
									normalizedAttributes.minimumActiveDays
								) }
								onCommit={ ( value ) =>
									updateNumberAttribute(
										'minimumActiveDays',
										value
									)
								}
							/>
							<ToggleControl
								label={ __(
									'Lock winner after selection',
									'wptypia-ab-test-block'
								) }
								checked={
									normalizedAttributes.lockWinnerAfterSelection
								}
								onChange={ ( value ) =>
									updateAttribute(
										'lockWinnerAfterSelection',
										value
									)
								}
							/>
						</>
					) }
					{ normalizedAttributes.winnerMode !== 'off' && (
						<div className="wp-block-abtest-block-test__panel-actions">
							{ normalizedAttributes.winnerMode ===
								'automatic' && (
								<Button
									variant="secondary"
									onClick={ reevaluateWinnerNow }
									disabled={
										isReevaluatingWinner || postId <= 0
									}
								>
									{ isReevaluatingWinner
										? __(
												'Reevaluating…',
												'wptypia-ab-test-block'
										  )
										: __(
												'Reevaluate now',
												'wptypia-ab-test-block'
										  ) }
								</Button>
							) }
							{ canUseCandidateAsManualWinner && (
								<Button
									variant="secondary"
									onClick={ useCandidateAsManualWinner }
									disabled={ ! canUseCandidateAsManualWinner }
								>
									{ __(
										'Use candidate as manual winner',
										'wptypia-ab-test-block'
									) }
								</Button>
							) }
							{ canReturnToAutomaticWinner && (
								<Button
									variant="secondary"
									onClick={ returnToAutomaticWinner }
									disabled={ ! canReturnToAutomaticWinner }
								>
									{ __(
										'Return to automatic winner',
										'wptypia-ab-test-block'
									) }
								</Button>
							) }
						</div>
					) }
					{ winnerControlError && (
						<Notice status="warning" isDismissible={ false }>
							{ winnerControlError }
						</Notice>
					) }
					<p className="wp-block-abtest-block-test__sidebar-note">
						{ automaticWinnerReasonSummary }
					</p>
				</PanelBody>
				<PanelBody
					title={ __( 'Tracking', 'wptypia-ab-test-block' ) }
					initialOpen={ false }
				>
					<Notice status="info" isDismissible={ false }>
						{ __(
							'An impression needs half the visible area for one second. An earlier CTA click also counts as an impression.',
							'wptypia-ab-test-block'
						) }
					</Notice>
					<Notice status="info" isDismissible={ false }>
						{ __(
							'Clicks record the first primary CTA click per page. Mark a CTA from the editor when a button or link block is selected. Custom HTML can still use data-abtest-cta manually. Without an explicit marker, links and buttons fall back automatically.',
							'wptypia-ab-test-block'
						) }
					</Notice>
					<Notice status="info" isDismissible={ false }>
						{ trackingCtaSummaryText }
					</Notice>
					<Button
						variant="secondary"
						disabled={ ! canManageTrackingPanelPrimaryCta }
						onClick={ () =>
							togglePrimaryCta( trackingPanelCtaTarget )
						}
					>
						{ isTrackingPanelPrimaryCta
							? __(
									'Remove primary CTA',
									'wptypia-ab-test-block'
							  )
							: __(
									'Mark as primary CTA',
									'wptypia-ab-test-block'
							  ) }
					</Button>
					<p className="wp-block-abtest-block-test__sidebar-note">
						{ canManageTrackingPanelPrimaryCta
							? sprintf(
									/* translators: 1: block label, 2: variant key */
									__(
										'Current selection: %1$s in Variant %2$s.',
										'wptypia-ab-test-block'
									),
									trackingPanelPrimaryCtaLabel,
									trackingPanelCtaTarget?.variantKey.toUpperCase() ??
										'A'
							  )
							: __(
									'Select a button or link block inside a variant to mark it as the primary CTA.',
									'wptypia-ab-test-block'
							  ) }
					</p>
					<ToggleControl
						label={ __(
							'Track impressions',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.trackImpressions }
						onChange={ ( value ) =>
							updateAttribute( 'trackImpressions', value )
						}
					/>
					<ToggleControl
						label={ __( 'Track clicks', 'wptypia-ab-test-block' ) }
						checked={ normalizedAttributes.trackClicks }
						onChange={ ( value ) =>
							updateAttribute( 'trackClicks', value )
						}
					/>
					<ToggleControl
						label={ __(
							'Share aggregate stats with visitors',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.shareStats }
						onChange={ ( value ) =>
							updateAttribute( 'shareStats', value )
						}
						help={ __(
							'Include block and experiment totals in public event responses and enabled analytics layers.',
							'wptypia-ab-test-block'
						) }
					/>
					<ToggleControl
						label={ __(
							'Dispatch browser events',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.emitBrowserEvents }
						onChange={ ( value ) =>
							updateAttribute( 'emitBrowserEvents', value )
						}
					/>
					<ToggleControl
						label={ __(
							'Push to window.kexpLayer',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.emitKexpLayer }
						onChange={ ( value ) =>
							updateAttribute( 'emitKexpLayer', value )
						}
					/>
					<ToggleControl
						label={ __(
							'Push to window.dataLayer',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.emitDataLayer }
						onChange={ ( value ) =>
							updateAttribute( 'emitDataLayer', value )
						}
					/>
					<ToggleControl
						label={ __(
							'Emit Clarity hook',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.emitClarityHook }
						onChange={ ( value ) =>
							updateAttribute( 'emitClarityHook', value )
						}
					/>
				</PanelBody>
				<PanelBody
					ref={ diagnosticsPanelRef }
					title={ __( 'Diagnostics', 'wptypia-ab-test-block' ) }
					opened={ isDiagnosticsPanelOpen }
					onToggle={ setIsDiagnosticsPanelOpen }
				>
					{ stats && (
						<div className="wp-block-abtest-block-test__stats-grid">
							{ renderStatsCard(
								__( 'This block', 'wptypia-ab-test-block' ),
								stats.instance
							) }
							{ renderStatsCard(
								__(
									'This experiment',
									'wptypia-ab-test-block'
								),
								stats.experiment
							) }
						</div>
					) }
					<div className="wp-block-abtest-block-test__debug-section">
						<h4 className="wp-block-abtest-block-test__debug-section-title">
							{ __(
								'Automatic winner',
								'wptypia-ab-test-block'
							) }
						</h4>
						<dl className="wp-block-abtest-block-test__debug-summary">
							<div>
								<dt>
									{ __( 'Mode', 'wptypia-ab-test-block' ) }
								</dt>
								<dd>{ automaticWinnerModeText }</dd>
							</div>
							<div>
								<dt>
									{ __( 'Reason', 'wptypia-ab-test-block' ) }
								</dt>
								<dd>{ automaticWinnerReasonSummary }</dd>
							</div>
							<div>
								<dt>
									{ __(
										'Current winner',
										'wptypia-ab-test-block'
									) }
								</dt>
								<dd>{ automaticWinnerText }</dd>
							</div>
							<div>
								<dt>
									{ __(
										'Last reevaluated',
										'wptypia-ab-test-block'
									) }
								</dt>
								<dd>{ automaticWinnerEvaluatedText }</dd>
							</div>
						</dl>
						<div className="wp-block-abtest-block-test__winner-progress">
							{ automaticWinnerProgress.map( ( row ) => (
								<div
									key={ row.variantKey }
									className="wp-block-abtest-block-test__winner-progress-row"
								>
									<div className="wp-block-abtest-block-test__winner-progress-head">
										<strong>
											{ sprintf(
												/* translators: %s: variant key */
												__(
													'Variant %s',
													'wptypia-ab-test-block'
												),
												row.variantKey.toUpperCase()
											) }
										</strong>
										<span>
											{ row.eligible
												? __(
														'Eligible',
														'wptypia-ab-test-block'
												  )
												: __(
														'Waiting',
														'wptypia-ab-test-block'
												  ) }
										</span>
									</div>
									<p className="wp-block-abtest-block-test__sidebar-note">
										{ useConversions ? (
											<>
												{ __(
													'Impressions',
													'wptypia-ab-test-block'
												) }{ ' ' }
												{ row.impressions } /{ ' ' }
												{
													normalizedAttributes.minimumImpressionsPerVariant
												}{ ' ' }
												·{ ' ' }
												{ __(
													'Conversions',
													'wptypia-ab-test-block'
												) }{ ' ' }
												{ row.successes } /{ ' ' }
												{ minimumSuccesses } ·{ ' ' }
												{ formatCtrPercentage(
													row.rate
												) }
											</>
										) : (
											sprintf(
												/* translators: 1: impressions current, 2: impressions required, 3: clicks current, 4: clicks required, 5: ctr percentage */
												__(
													'Impressions %1$d / %2$d, clicks %3$d / %4$d, CTR %5$s',
													'wptypia-ab-test-block'
												),
												row.impressions,
												normalizedAttributes.minimumImpressionsPerVariant,
												row.successes,
												normalizedAttributes.minimumClicksPerVariant,
												formatCtrPercentage( row.rate )
											)
										) }
									</p>
								</div>
							) ) }
						</div>
					</div>
					<div className="wp-block-abtest-block-test__debug-section">
						<div className="wp-block-abtest-block-test__debug-section-head">
							<h4 className="wp-block-abtest-block-test__debug-section-title">
								{ __(
									'Current state',
									'wptypia-ab-test-block'
								) }
							</h4>
							<div className="wp-block-abtest-block-test__stats-actions">
								<Button
									variant="secondary"
									onClick={ refreshStats }
									disabled={ isStatsLoading || postId <= 0 }
								>
									{ isStatsLoading
										? __(
												'Refreshing…',
												'wptypia-ab-test-block'
										  )
										: __(
												'Refresh stats',
												'wptypia-ab-test-block'
										  ) }
								</Button>
							</div>
						</div>
						<dl className="wp-block-abtest-block-test__debug-summary">
							<div>
								<dt>
									{ __(
										'Preview mode',
										'wptypia-ab-test-block'
									) }
								</dt>
								<dd>{ previewModeText }</dd>
							</div>
							<div>
								<dt>
									{ __(
										'Assignment source',
										'wptypia-ab-test-block'
									) }
								</dt>
								<dd>{ assignmentSourceText }</dd>
							</div>
							<div>
								<dt>
									{ __(
										'Winner state',
										'wptypia-ab-test-block'
									) }
								</dt>
								<dd>{ winnerStateText }</dd>
							</div>
							<div>
								<dt>
									{ __(
										'Last stats update',
										'wptypia-ab-test-block'
									) }
								</dt>
								<dd>{ latestStatsUpdatedText }</dd>
							</div>
						</dl>
						{ previewMode === 'winner' &&
							! winnerPreviewState.variant && (
								<Notice
									status="warning"
									isDismissible={ false }
								>
									{ __(
										'Winner preview is active, but no resolved winner is available yet.',
										'wptypia-ab-test-block'
									) }
								</Notice>
							) }
						{ statsError && (
							<Notice status="warning" isDismissible={ false }>
								{ statsError }
							</Notice>
						) }
						{ ! isStatsLoading &&
							! statsError &&
							! hasTrackedStats && (
								<Notice status="info" isDismissible={ false }>
									{ __(
										'No tracked events yet. Once front-end impressions or clicks are counted, stats will appear here.',
										'wptypia-ab-test-block'
									) }
								</Notice>
							) }
						{ structureRepairNote && (
							<Notice status="warning" isDismissible={ false }>
								{ structureRepairNote }
							</Notice>
						) }
					</div>

					<div className="wp-block-abtest-block-test__debug-section">
						<h4 className="wp-block-abtest-block-test__debug-section-title">
							{ __( 'Notes', 'wptypia-ab-test-block' ) }
						</h4>
						{ showAssignmentLabel && (
							<p className="wp-block-abtest-block-test__sidebar-note">
								{ assignmentPreviewText }
							</p>
						) }
						{ showWinnerState && (
							<p className="wp-block-abtest-block-test__sidebar-note">
								{ winnerStateText }
							</p>
						) }
						{ enableQueryPreviewHints && (
							<p className="wp-block-abtest-block-test__sidebar-note">
								{ queryPreviewHint }
							</p>
						) }
						{ structureRepairNote && (
							<p className="wp-block-abtest-block-test__sidebar-note">
								{ structureRepairNote }
							</p>
						) }
					</div>
				</PanelBody>
				<PanelBody
					title={ __( 'Preview', 'wptypia-ab-test-block' ) }
					initialOpen={ false }
				>
					<SelectControl
						label={ __( 'Preview mode', 'wptypia-ab-test-block' ) }
						value={ previewMode }
						options={ [
							{
								label: __(
									'Traffic mode',
									'wptypia-ab-test-block'
								),
								value: 'traffic',
							},
							{
								label: __(
									'Winner preview',
									'wptypia-ab-test-block'
								),
								value: 'winner',
							},
						] }
						onChange={ ( value ) => {
							if ( value === 'winner' ) {
								previewWinnerMode();
								return;
							}

							previewTrafficMode();
						} }
						help={ __(
							'Traffic mode edits one variant at a time. Winner preview lets you inspect the resolved winner without changing saved settings.',
							'wptypia-ab-test-block'
						) }
					/>
					<Notice status="info" isDismissible={ false }>
						{ previewSummary }
					</Notice>
					{ permalink && (
						<>
							<p className="wp-block-abtest-block-test__sidebar-note">
								{ __(
									'Open the published version in a new tab without recording this experiment.',
									'wptypia-ab-test-block'
								) }
							</p>
							<div className="wp-block-abtest-block-test__panel-actions">
								{ variantKeys.map( ( key ) => {
									const url = new URL(
										permalink,
										window.location.href
									);
									url.searchParams.set(
										'abtest',
										normalizedAttributes.experimentId +
											':' +
											key
									);
									return (
										<Button
											key={ key }
											variant="secondary"
											href={ url.href }
											target="_blank"
											rel="noopener noreferrer"
										>
											{ sprintf(
												/* translators: %s is the variant letter. */
												__(
													'Preview %s',
													'wptypia-ab-test-block'
												),
												key.toUpperCase()
											) }
										</Button>
									);
								} ) }
							</div>
						</>
					) }
					{ previewMode === 'winner' &&
						! winnerPreviewState.variant && (
							<Notice status="warning" isDismissible={ false }>
								{ __(
									'Winner preview has no resolved variant to show yet.',
									'wptypia-ab-test-block'
								) }
							</Notice>
						) }
				</PanelBody>
				<PanelBody
					title={ __(
						'Experiment Identity',
						'wptypia-ab-test-block'
					) }
					initialOpen={ false }
				>
					<div className="wp-block-abtest-block-test__field-actions">
						<Button
							variant="secondary"
							onClick={ () =>
								setIsEditingExperimentId(
									( current ) => ! current
								)
							}
						>
							{ isEditingExperimentId
								? __(
										'Done editing ID',
										'wptypia-ab-test-block'
								  )
								: __(
										'Edit Experiment ID',
										'wptypia-ab-test-block'
								  ) }
						</Button>
						<Button
							variant="secondary"
							onClick={ handleCopyExperimentId }
						>
							{ copyExperimentIdStatus === 'copied'
								? __( 'Copied', 'wptypia-ab-test-block' )
								: __( 'Copy ID', 'wptypia-ab-test-block' ) }
						</Button>
					</div>
					{ copyExperimentIdStatus === 'error' && (
						<Notice status="warning" isDismissible={ false }>
							{ __(
								'Could not copy the Experiment ID. Try selecting the value manually.',
								'wptypia-ab-test-block'
							) }
						</Notice>
					) }
					<ExperimentField
						maxLength={ 191 }
						label={ __( 'Experiment ID', 'wptypia-ab-test-block' ) }
						value={ normalizedAttributes.experimentId }
						disabled={ ! isEditingExperimentId }
						onCommit={ ( value ) => changeExperimentId( value ) }
						help={ __(
							'Use lowercase letters, numbers, underscores or hyphens. A new ID starts fresh block counters.',
							'wptypia-ab-test-block'
						) }
					/>
					{ isEditingExperimentId && (
						<Notice status="warning" isDismissible={ false }>
							{ __(
								'Changing the Experiment ID after stats exist will split future tracking into a new experiment history. Only change it when you intentionally want a different grouping key.',
								'wptypia-ab-test-block'
							) }
						</Notice>
					) }
					<ExperimentField
						maxLength={ 50 }
						label={ __(
							'Preview query key',
							'wptypia-ab-test-block'
						) }
						value={ normalizedAttributes.previewQueryKey }
						onCommit={ ( value ) =>
							updateAttribute(
								'previewQueryKey',
								sanitizeKey( value, 50 ) ||
									normalizedAttributes.previewQueryKey
							)
						}
						help={ __(
							'Supports both ?your_key=b and ?abtest=experimentId:b.',
							'wptypia-ab-test-block'
						) }
					/>
					<ToggleControl
						label={ __(
							'Sticky assignment',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.stickyAssignment }
						onChange={ ( value ) =>
							updateAttribute( 'stickyAssignment', value )
						}
						help={
							normalizedAttributes.stickyAssignment
								? __(
										'Keeps the assigned variant stable for the current browser using a first-party cookie.',
										'wptypia-ab-test-block'
								  )
								: __(
										'Weighted random is recalculated on every page load.',
										'wptypia-ab-test-block'
								  )
						}
					/>
					{ normalizedAttributes.stickyAssignment && (
						<SelectControl
							label={ __(
								'Sticky scope',
								'wptypia-ab-test-block'
							) }
							value={ normalizedAttributes.stickyScope }
							options={ [
								{
									label: __(
										'Page block',
										'wptypia-ab-test-block'
									),
									value: 'instance',
								},
								{
									label: __(
										'Shared experiment',
										'wptypia-ab-test-block'
									),
									value: 'experiment',
								},
							] }
							help={
								normalizedAttributes.stickyScope ===
								'experiment'
									? __(
											'Shares one sticky assignment across every page using the same Experiment ID.',
											'wptypia-ab-test-block'
									  )
									: __(
											'Keeps sticky assignment scoped to this page and block instance only.',
											'wptypia-ab-test-block'
									  )
							}
							onChange={ ( value ) =>
								updateAttribute(
									'stickyScope',
									value as StickyScope
								)
							}
						/>
					) }
				</PanelBody>
				<PanelBody
					title={ __(
						'Experiment lifecycle',
						'wptypia-ab-test-block'
					) }
					initialOpen={ false }
				>
					<Notice status="info" isDismissible={ false }>
						{ __(
							'Start a fresh experiment without deleting prior stats. The current content stays in place while new IDs begin a new history.',
							'wptypia-ab-test-block'
						) }
					</Notice>
					<div className="wp-block-abtest-block-test__field-actions">
						<ApplyWinner
							clientId={ clientId }
							suggested={ currentResolvedWinnerVariantKey }
						/>
						<Button
							variant="secondary"
							onClick={ startNewExperiment }
						>
							{ __(
								'Start new experiment',
								'wptypia-ab-test-block'
							) }
						</Button>
						<Button
							variant="secondary"
							disabled={ ! currentResolvedWinnerVariantKey }
							onClick={ useCurrentWinnerAsNewBaseline }
						>
							{ __(
								'Use current winner as new baseline',
								'wptypia-ab-test-block'
							) }
						</Button>
					</div>
					{ currentResolvedWinnerVariantKey ? (
						<p className="wp-block-abtest-block-test__sidebar-note">
							{ sprintf(
								/* translators: %s: variant key */
								__(
									'Current resolved winner: Variant %s.',
									'wptypia-ab-test-block'
								),
								currentResolvedWinnerVariantKey.toUpperCase()
							) }
						</p>
					) : (
						<p className="wp-block-abtest-block-test__sidebar-note">
							{ __(
								'Use current winner as new baseline becomes available after a manual or automatic winner resolves.',
								'wptypia-ab-test-block'
							) }
						</p>
					) }
				</PanelBody>
				<PanelBody
					ref={ variantStructurePanelRef }
					title={ __( 'Variant structure', 'wptypia-ab-test-block' ) }
					opened={ isVariantStructurePanelOpen }
					onToggle={ setIsVariantStructurePanelOpen }
				>
					<p className="wp-block-abtest-block-test__sidebar-note">
						{ sprintf(
							/* translators: %s: variant key */
							__(
								'Variant %s is the current structure source. Matching blocks keep their target content when the block type and order line up.',
								'wptypia-ab-test-block'
							),
							structureSourceVariantKey.toUpperCase()
						) }
					</p>
					<p className="wp-block-abtest-block-test__sidebar-note">
						{ variantStructureSummaryText }
					</p>
					<div className="wp-block-abtest-block-test__structure-status-list">
						{ variantStructureStatuses.map( ( status ) => (
							<div
								key={ status.variantKey }
								className="wp-block-abtest-block-test__structure-status-row"
							>
								<strong>
									{ sprintf(
										/* translators: %s: variant key */
										__(
											'Variant %s',
											'wptypia-ab-test-block'
										),
										status.variantKey.toUpperCase()
									) }
								</strong>
								<span>
									{ status.matches
										? __(
												'matches',
												'wptypia-ab-test-block'
										  )
										: __(
												'differs',
												'wptypia-ab-test-block'
										  ) }
								</span>
							</div>
						) ) }
					</div>
					<p className="wp-block-abtest-block-test__sidebar-note">
						{ __(
							'Missing blocks are filled from the active variant structure, and extra blocks are removed from the target variants.',
							'wptypia-ab-test-block'
						) }
					</p>
					<Button
						variant="secondary"
						disabled={ ! hasVariantStructureDrift }
						onClick={ syncStructureFromActiveVariant }
					>
						{ __(
							'Sync structure from active variant',
							'wptypia-ab-test-block'
						) }
					</Button>
					{ variantStructureFeedback && (
						<p
							className={ `wp-block-abtest-block-test__sidebar-note wp-block-abtest-block-test__sidebar-note--${ variantStructureFeedback.kind }` }
						>
							{ variantStructureFeedback.message }
						</p>
					) }
				</PanelBody>
				<PanelBody
					title={ __( 'Compare variants', 'wptypia-ab-test-block' ) }
					initialOpen={ false }
				>
					<p className="wp-block-abtest-block-test__sidebar-note">
						{ sprintf(
							/* translators: %s: active variant key */
							__(
								'Comparing every variant against the active structure in Variant %s.',
								'wptypia-ab-test-block'
							),
							structureSourceVariantKey.toUpperCase()
						) }
					</p>
					{ allComparedVariantsMatch && (
						<Notice status="info" isDismissible={ false }>
							{ __(
								'All compared variants match the active baseline.',
								'wptypia-ab-test-block'
							) }
						</Notice>
					) }
					{ hasVariantStructureDrift && (
						<Notice status="warning" isDismissible={ false }>
							<p>{ variantStructureSummaryText }</p>
							<Button
								className="wp-block-abtest-block-test__compare-shortcut"
								variant="secondary"
								onClick={ () => openVariantStructurePanel() }
							>
								{ __(
									'Open Variant structure',
									'wptypia-ab-test-block'
								) }
							</Button>
						</Notice>
					) }
					<div className="wp-block-abtest-block-test__compare-grid">
						{ compareVariantCards.map( ( card ) => (
							<div
								key={ card.variantKey }
								className="wp-block-abtest-block-test__compare-card"
							>
								<div className="wp-block-abtest-block-test__compare-head">
									<h4 className="wp-block-abtest-block-test__compare-title">
										{ sprintf(
											/* translators: %s: variant key */
											__(
												'Variant %s',
												'wptypia-ab-test-block'
											),
											card.variantKey.toUpperCase()
										) }
									</h4>
									{ card.badges.length > 0 && (
										<div className="wp-block-abtest-block-test__compare-badges">
											{ card.badges.map( ( label ) => (
												<span
													key={ label }
													className="wp-block-abtest-block-test__compare-badge"
												>
													{ label }
												</span>
											) ) }
										</div>
									) }
								</div>
								{ card.matchesBaseline ? (
									<p className="wp-block-abtest-block-test__compare-status">
										{ card.isBaseline
											? __(
													'Active baseline',
													'wptypia-ab-test-block'
											  )
											: __(
													'Matches active baseline',
													'wptypia-ab-test-block'
											  ) }
									</p>
								) : null }
								{ card.fields.length > 0 && (
									<dl className="wp-block-abtest-block-test__debug-summary">
										{ card.fields.map( ( field ) => (
											<div key={ field.key }>
												<dt>{ field.label }</dt>
												<dd>
													{ Array.isArray(
														field.badges
													) &&
													field.badges.length > 0 ? (
														<div className="wp-block-abtest-block-test__compare-badges">
															{ field.badges.map(
																( badge ) => (
																	<span
																		key={
																			badge
																		}
																		className="wp-block-abtest-block-test__compare-badge"
																	>
																		{
																			badge
																		}
																	</span>
																)
															) }
														</div>
													) : null }
													{ field.valueText ? (
														<p className="wp-block-abtest-block-test__compare-value">
															{ field.valueText }
														</p>
													) : null }
													{ field.listValues ? (
														<ul className="wp-block-abtest-block-test__compare-list">
															{ field.listValues.map(
																( line ) => (
																	<li
																		key={
																			line
																		}
																	>
																		{ line }
																	</li>
																)
															) }
														</ul>
													) : null }
													{ field.baselineText ? (
														<p className="wp-block-abtest-block-test__compare-baseline">
															{ sprintf(
																/* translators: %s: baseline field summary */
																__(
																	'Baseline: %s',
																	'wptypia-ab-test-block'
																),
																field.baselineText
															) }
														</p>
													) : null }
												</dd>
											</div>
										) ) }
									</dl>
								) }
								{ ! card.isBaseline && (
									<div className="wp-block-abtest-block-test__compare-actions">
										<Button
											variant="secondary"
											onClick={ () =>
												activateVariantEditor(
													card.variantKey
												)
											}
										>
											{ sprintf(
												/* translators: %s: variant key */
												__(
													'Edit Variant %s',
													'wptypia-ab-test-block'
												),
												card.variantKey.toUpperCase()
											) }
										</Button>
										{ card.fields.some(
											( field ) =>
												field.key === 'structure'
										) && (
											<Button
												variant="secondary"
												onClick={
													syncStructureFromActiveVariant
												}
											>
												{ __(
													'Sync structure now',
													'wptypia-ab-test-block'
												) }
											</Button>
										) }
									</div>
								) }
							</div>
						) ) }
					</div>
				</PanelBody>
				<PanelBody
					title={ __( 'Front-end Output', 'wptypia-ab-test-block' ) }
					initialOpen={ false }
				>
					<SelectControl
						label={ __(
							'Front-end output',
							'wptypia-ab-test-block'
						) }
						value={ normalizedAttributes.frontRenderMode }
						options={ [
							{
								label: __(
									'Only render chosen variant',
									'wptypia-ab-test-block'
								),
								value: 'dom-prune',
							},
							{
								label: __(
									'Keep all variants in HTML',
									'wptypia-ab-test-block'
								),
								value: 'css-hide',
							},
							{
								label: __(
									'Shared page cache',
									'wptypia-ab-test-block'
								),
								value: 'cache',
							},
						] }
						onChange={ ( value ) =>
							updateAttribute(
								'frontRenderMode',
								value as FrontRenderMode
							)
						}
						help={
							{
								cache: __(
									'All versions are public. JavaScript requests a fresh assignment. Without it, visitors see A.',
									'wptypia-ab-test-block'
								),
								'css-hide': __(
									'Compatibility mode. Keep every variant in the HTML with inactive versions hidden.',
									'wptypia-ab-test-block'
								),
								'dom-prune': __(
									'Recommended. Only the chosen variant is rendered into the front-end HTML.',
									'wptypia-ab-test-block'
								),
							}[
								normalizedAttributes.frontRenderMode as FrontRenderMode
							]
						}
					/>
				</PanelBody>
				<PanelBody
					title={ __( 'Labels & Hints', 'wptypia-ab-test-block' ) }
					initialOpen={ false }
				>
					<ToggleControl
						label={ __(
							'Show assignment label',
							'wptypia-ab-test-block'
						) }
						checked={ normalizedAttributes.showRuntimeLabel }
						onChange={ ( value ) =>
							updateAttribute( 'showRuntimeLabel', value )
						}
						help={ __(
							'Show the same assignment label in the editor preview and on the front end.',
							'wptypia-ab-test-block'
						) }
					/>
					<ToggleControl
						label={ __(
							'Show assignment note in diagnostics',
							'wptypia-ab-test-block'
						) }
						checked={ showAssignmentLabel }
						onChange={ setShowAssignmentLabel }
					/>
					<ToggleControl
						label={ __(
							'Show winner note in diagnostics',
							'wptypia-ab-test-block'
						) }
						checked={ showWinnerState }
						onChange={ setShowWinnerState }
					/>
					<ToggleControl
						label={ __(
							'Show query preview hints',
							'wptypia-ab-test-block'
						) }
						checked={ enableQueryPreviewHints }
						onChange={ setEnableQueryPreviewHints }
					/>
				</PanelBody>
			</InspectorControls>
			<div
				{ ...useBlockProps( {
					className: 'wp-block-abtest-block-test',
				} ) }
			>
				<div className="wp-block-abtest-block-test__header">
					<VariantSwitcher
						keys={ variantKeys }
						active={ activePreviewVariantKey }
						weights={ normalizedAttributes.weights }
						onSelect={ activateVariantEditor }
					/>
					{ ! canApplyStarterTemplates &&
						previewMode === 'traffic' && (
							<p className="wp-block-abtest-block-test__cta-badge">
								{ trackingCanvasBadgeText }
							</p>
						) }
					<button
						className="wp-block-abtest-block-test__report"
						type="button"
						aria-expanded={ showResults }
						onClick={ () => {
							selectBlock( clientId );
							setShowResults( ! showResults );
							if ( ! showResults ) {
								refreshStats();
							}
						} }
					>
						{ showResults
							? __( 'Hide results', 'wptypia-ab-test-block' )
							: __( 'View results', 'wptypia-ab-test-block' ) }
					</button>
				</div>
				{ assignmentLabelText && (
					<p className="wp-block-abtest-block-test__runtime-label">
						{ assignmentLabelText }
					</p>
				) }
				{ showResults && (
					<ResultsTable
						stats={ stats }
						days={ normalizedAttributes.evaluationWindowDays }
						status={ winnerStateText }
						tracking={
							( useConversions ||
								normalizedAttributes.trackClicks ) &&
							normalizedAttributes.trackImpressions
						}
						error={ statsError }
						loading={ isStatsLoading }
						refresh={ refreshStats }
					/>
				) }
				<div className="wp-block-abtest-block-test__inline-notices">
					{ previewMode === 'traffic' && hasVariantStructureDrift && (
						<Notice
							className="wp-block-abtest-block-test__inline-notice"
							status="warning"
							isDismissible={ false }
						>
							<div className="wp-block-abtest-block-test__inline-notice-actions">
								<span>
									{ getVariantStructureCanvasNoticeText(
										driftedVariantKeys,
										structureSourceVariantKey
									) }
								</span>
								<Button
									variant="secondary"
									onClick={ syncStructureFromActiveVariant }
								>
									{ __(
										'Sync now',
										'wptypia-ab-test-block'
									) }
								</Button>
							</div>
						</Notice>
					) }
					{ previewMode === 'winner' &&
						! winnerPreviewState.variant && (
							<Notice
								className="wp-block-abtest-block-test__inline-notice"
								status="warning"
								isDismissible={ false }
							>
								{ __(
									'Winner preview has no resolved variant yet.',
									'wptypia-ab-test-block'
								) }
							</Notice>
						) }
					{ validationErrors.map( ( error ) => (
						<Notice
							key={ error }
							className="wp-block-abtest-block-test__inline-notice"
							status="warning"
							isDismissible={ false }
						>
							{ error }
						</Notice>
					) ) }
					{ ( previewMode === 'winner' ||
						validationErrors.length > 0 ) && (
						<div className="wp-block-abtest-block-test__inline-summary">
							{ previewMode === 'winner'
								? previewSummary
								: validationErrors[ 0 ] }
						</div>
					) }
				</div>
				<div className="wp-block-abtest-block-test__stage">
					{ ( canApplyStarterTemplates ||
						sampleIds.length > 0 ||
						( buttonTest && previewMode === 'traffic' ) ) && (
						<QuickStartPanel
							key={
								buttonTest
									? JSON.stringify( buttonTest )
									: 'setup'
							}
							keys={ variantKeys }
							linksOnly={ sampleIds.length > 0 }
							test={ buttonTest }
							onApply={ applyButtonTest }
						/>
					) }
					{ ! canApplyStarterTemplates &&
						! sampleIds.length &&
						showSetupGuide && (
							<Notice
								className="abtb-next"
								status="success"
								onRemove={ () => setShowSetupGuide( false ) }
							>
								<strong>
									{ __(
										'How to run this test',
										'wptypia-ab-test-block'
									) }
								</strong>
								<SetupGuide
									goalKey={ normalizedAttributes.goalKey }
								/>
							</Notice>
						) }
					{ canApplyStarterTemplates && (
						<details className="wp-block-abtest-block-test__starter-picker">
							<summary className="wp-block-abtest-block-test__starter-picker-title">
								{ __(
									'Quick-start templates',
									'wptypia-ab-test-block'
								) }
							</summary>
							<p className="wp-block-abtest-block-test__starter-picker-note">
								{ __(
									'Choose a layout for all variants or add blocks below. Change one thing at a time, then replace the sample button links.',
									'wptypia-ab-test-block'
								) }
							</p>
							<div className="wp-block-abtest-block-test__starter-picker-actions">
								{ starterTemplateOptions.map( ( template ) => (
									<Button
										key={ template.id }
										variant="secondary"
										onClick={ () =>
											applyStarterTemplate( template.id )
										}
									>
										{ template.label }
									</Button>
								) ) }
							</div>
						</details>
					) }
					<InnerBlocks
						allowedBlocks={ ALLOWED_BLOCKS }
						renderAppender={ () => null }
					/>
				</div>
			</div>
		</>
	);
}

function createFreshExperimentIdentity(
	attributes: AbTestExperimentAttributes
) {
	const nextBlockInstanceId = generateBlockInstanceId();
	const nextExperimentId = generateExperimentId( nextBlockInstanceId );
	const currentDefaultPreviewQueryKey = getDefaultPreviewQueryKey(
		attributes.experimentId
	);

	return {
		nextBlockInstanceId,
		nextExperimentId,
		nextPreviewQueryKey:
			attributes.previewQueryKey === currentDefaultPreviewQueryKey
				? getDefaultPreviewQueryKey( nextExperimentId )
				: attributes.previewQueryKey,
	};
}

async function copyTextToClipboard( value: string ) {
	if ( navigator.clipboard?.writeText ) {
		try {
			await navigator.clipboard.writeText( value );
			return true;
		} catch ( error ) {
			// Fall through to legacy copy for environments without clipboard permissions.
		}
	}

	try {
		const textarea = document.createElement( 'textarea' );
		textarea.value = value;
		textarea.setAttribute( 'readonly', 'readonly' );
		textarea.style.position = 'fixed';
		textarea.style.opacity = '0';
		textarea.style.pointerEvents = 'none';
		document.body.appendChild( textarea );
		textarea.focus();
		textarea.select();
		const didCopy = document.execCommand( 'copy' );
		document.body.removeChild( textarea );
		return didCopy;
	} catch ( error ) {
		return false;
	}
}
