import {
	Button,
	PanelBody,
	SelectControl,
	TextControl,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { excludedBy, planSample } from '../../lib/planning';
import { editorLocale } from '../../lib/runtime-label';
import type { AbTestExperimentAttributes as Config } from '../../types';

export function SamplePlanner( { config }: { config: Config } ) {
	const [ from, setFrom ] = useState( '5' );
	const [ to, setTo ] = useState( '6' );
	const [ daily, setDaily ] = useState( '1000' );
	const plan = planSample(
		config,
		Number( from ),
		Number( to ),
		Number( daily )
	);
	const locale = editorLocale();
	return (
		<PanelBody
			initialOpen={ false }
			title={ __( 'Sample size planner', 'wptypia-ab-test-block' ) }
		>
			<p>
				{ config.automaticMetric === 'conversion'
					? __( 'Conversion rate', 'wptypia-ab-test-block' )
					: __( 'Click-through rate', 'wptypia-ab-test-block' ) }
			</p>
			<div className="abtb-plan-inputs">
				<TextControl
					type="number"
					min={ 0 }
					max={ 100 }
					step="any"
					label={ __( 'Baseline (%)', 'wptypia-ab-test-block' ) }
					value={ from }
					onChange={ setFrom }
				/>
				<TextControl
					type="number"
					min={ 0 }
					max={ 100 }
					step="any"
					label={ __( 'Target (%)', 'wptypia-ab-test-block' ) }
					value={ to }
					onChange={ setTo }
				/>
			</div>
			<TextControl
				type="number"
				min={ 1 }
				step={ 1 }
				label={ __( 'Impressions per day', 'wptypia-ab-test-block' ) }
				value={ daily }
				onChange={ setDaily }
			/>
			<div role="status" className="abtb-plan-result">
				{ plan ? (
					<>
						<strong>
							{ plan.total.toLocaleString( locale ) } ·{ ' ' }
							{ __( 'Impressions', 'wptypia-ab-test-block' ) }
						</strong>
						<p>
							{ plan.counts.map( ( n, i ) => (
								<bdi key={ String.fromCharCode( 65 + i ) }>
									{ String.fromCharCode( 65 + i ) }{ ' ' }
									{ n.toLocaleString( locale ) }
									{ i + 1 < plan.counts.length ? ' · ' : '' }
								</bdi>
							) ) }
						</p>
						{ __( 'Estimated end (UTC)', 'wptypia-ab-test-block' ) }
						<br />
						<strong>
							<time
								dateTime={ new Date( plan.end ).toISOString() }
							>
								{ new Date( plan.end ).toLocaleDateString(
									locale,
									{
										timeZone: 'UTC',
										year: 'numeric',
										month: 'short',
										day: 'numeric',
									}
								) }
							</time>
						</strong>
						{ plan.tooLong && (
							<p>
								{ __(
									'Allow more time in the schedule or evaluation window.',
									'wptypia-ab-test-block'
								) }
							</p>
						) }
					</>
				) : (
					__(
						'Use two different rates between 0 and 100 and give every variant traffic.',
						'wptypia-ab-test-block'
					)
				) }
			</div>
			<p>
				{ __(
					'Fresh run estimate. Power 80%, confidence 95%. A winner may take longer.',
					'wptypia-ab-test-block'
				) }
			</p>
		</PanelBody>
	);
}

export function AudiencePreview( { config }: { config: Config } ) {
	const [ open, setOpen ] = useState( false );
	const [ device, setDevice ] = useState< 'desktop' | 'mobile' >( 'desktop' );
	const [ login, setLogin ] = useState< 'guest' | 'member' >( 'guest' );
	const [ source, setSource ] = useState( '' );
	const [ host, setHost ] = useState( '' );
	const miss = excludedBy( config, device, login, source, host );
	const reasons = [
		miss.device && __( 'Device', 'wptypia-ab-test-block' ),
		miss.login && __( 'Login status', 'wptypia-ab-test-block' ),
		miss.source && 'utm_source',
		miss.host && __( 'Referring domain', 'wptypia-ab-test-block' ),
	].filter( Boolean );
	return (
		<>
			<Button
				variant="secondary"
				aria-expanded={ open }
				onClick={ () => setOpen( ! open ) }
			>
				{ __( 'Test audience', 'wptypia-ab-test-block' ) }
			</Button>
			{ open && (
				<fieldset className="abtb-plan-result">
					<legend>
						{ __( 'Test audience', 'wptypia-ab-test-block' ) }
					</legend>
					<SelectControl
						label={ __( 'Device', 'wptypia-ab-test-block' ) }
						value={ device }
						onChange={ setDevice }
						options={ [
							{
								value: 'desktop',
								label: __( 'Desktop', 'wptypia-ab-test-block' ),
							},
							{
								value: 'mobile',
								label: __(
									'Mobile and tablet',
									'wptypia-ab-test-block'
								),
							},
						] }
					/>
					<SelectControl
						label={ __( 'Login status', 'wptypia-ab-test-block' ) }
						value={ login }
						onChange={ setLogin }
						options={ [
							{
								value: 'guest',
								label: __(
									'Signed out',
									'wptypia-ab-test-block'
								),
							},
							{
								value: 'member',
								label: __(
									'Signed in',
									'wptypia-ab-test-block'
								),
							},
						] }
					/>
					<TextControl
						label="utm_source"
						value={ source }
						onChange={ setSource }
					/>
					<TextControl
						label={ __(
							'Referring domain',
							'wptypia-ab-test-block'
						) }
						value={ host }
						onChange={ setHost }
					/>
					<div role="status">
						<strong>
							{ reasons.length
								? __(
										'Excluded. A without tracking.',
										'wptypia-ab-test-block'
								  )
								: __(
										'Matches the audience.',
										'wptypia-ab-test-block'
								  ) }
						</strong>
						{ !! reasons.length && (
							<p>{ reasons.join( ' · ' ) }</p>
						) }
					</div>
				</fieldset>
			) }
		</>
	);
}
