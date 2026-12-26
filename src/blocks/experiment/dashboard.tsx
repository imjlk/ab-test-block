import { RestoreExperiment } from './restore';
import { SalesTable } from './sales';
import apiFetch from '@wordpress/api-fetch';
import { Button, Modal, Notice, Spinner } from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import typia from 'typia';
import type { AbTestRunsResponse, ExperimentRun } from '../../api-types';
import { routes } from '../../api-routes';
import { reportCsv, reportRate } from '../../lib/export';
import { editorLocale } from '../../lib/runtime-label';
import { formatCtrPercentage } from './results';
import './dashboard.scss';

const isReport = typia.createIs< AbTestRunsResponse >();
const pageSize = 12;

function audienceLabel( run: ExperimentRun ) {
	const device = {
		mobile: __( 'Mobile and tablet', 'wptypia-ab-test-block' ),
		desktop: __( 'Desktop', 'wptypia-ab-test-block' ),
		all: '',
	}[ run.deviceTarget ?? 'all' ];
	const login = {
		member: __( 'Signed in', 'wptypia-ab-test-block' ),
		guest: __( 'Signed out', 'wptypia-ab-test-block' ),
		all: '',
	}[ run.loginTarget ?? 'all' ];
	return [
		device,
		login,
		run.utmSource && 'utm_source=' + run.utmSource,
		run.referrerHost,
	]
		.filter( Boolean )
		.join( ' · ' );
}

function download( rows: ExperimentRun[] ) {
	const url = URL.createObjectURL(
		new Blob( [ reportCsv( rows ) ], { type: 'text/csv;charset=utf-8' } )
	);
	const anchor = document.createElement( 'a' );
	anchor.href = url;
	anchor.download =
		'wptypia-ab-test-block-' +
		new Date().toISOString().slice( 0, 10 ) +
		'.csv';
	anchor.click();
	window.setTimeout( () => URL.revokeObjectURL( url ), 1000 );
}

export function DashboardButton() {
	const [ open, setOpen ] = useState( false );
	return (
		<>
			<Button
				className="abtb-reports-button"
				variant="secondary"
				onClick={ () => setOpen( true ) }
			>
				{ __( 'A/B experiments', 'wptypia-ab-test-block' ) }
			</Button>
			{ open && <Dashboard close={ () => setOpen( false ) } /> }
		</>
	);
}

export function Dashboard( { close }: { close: () => void } ) {
	const [ rows, setRows ] = useState< ExperimentRun[] >( [] );
	const [ loading, setLoading ] = useState( true );
	const [ failed, setFailed ] = useState( false );
	const [ attempt, retry ] = useState( 0 );
	const [ status, setStatus ] = useState( 'all' );
	const [ search, setSearch ] = useState( '' );
	const [ page, setPage ] = useState( 0 );
	useEffect( () => {
		const controller = new AbortController();
		const { signal } = controller;
		async function load() {
			let before = 0;
			setRows( [] );
			setFailed( false );
			setLoading( true );
			try {
				do {
					const data: unknown = await apiFetch( {
						path: routes.runs.path + '?before=' + before,
						signal,
					} );
					if ( signal.aborted ) {
						return;
					}
					if (
						! isReport( data ) ||
						( before && data.before >= before )
					) {
						throw new Error();
					}
					before = data.before;
					setRows( ( current ) => current.concat( data.runs ) );
				} while ( before );
			} catch {
				if ( ! signal.aborted ) {
					setFailed( true );
				}
			} finally {
				if ( ! signal.aborted ) {
					setLoading( false );
				}
			}
		}
		void load();
		return () => controller.abort();
	}, [ attempt ] );
	const statuses = {
		all: __( 'All', 'wptypia-ab-test-block' ),
		running: __( 'Running', 'wptypia-ab-test-block' ),
		scheduled: __( 'Scheduled', 'wptypia-ab-test-block' ),
		paused: __( 'Paused', 'wptypia-ab-test-block' ),
		ended: __( 'Ended', 'wptypia-ab-test-block' ),
		draft: __( 'Unpublished', 'wptypia-ab-test-block' ),
		archived: __( 'History', 'wptypia-ab-test-block' ),
	};
	const query = search.trim().toLowerCase();
	const results = rows.filter(
		( row ) =>
			( status === 'all' || row.status === status ) &&
			[
				row.experimentId,
				row.experimentLabel,
				row.title,
				row.blockInstanceId,
				row.goalKey,
				String( row.productId ?? '' ),
				audienceLabel( row ),
			].some( ( field ) => field.toLowerCase().includes( query ) )
	);
	const locale = editorLocale();
	const offset = page * pageSize;
	const title = __( 'A/B experiments', 'wptypia-ab-test-block' );
	const searchLabel = __( 'Search experiments', 'wptypia-ab-test-block' );
	return (
		<Modal
			title={ title }
			onRequestClose={ close }
			size="large"
			className="abtb-dashboard"
		>
			<div className="abtb-board">
				<div className="abtb-actions">
					<select
						aria-label={ __( 'Status', 'wptypia-ab-test-block' ) }
						value={ status }
						onChange={ ( event ) => {
							setPage( 0 );
							setStatus( event.target.value );
						} }
					>
						{ Object.entries( statuses ).map(
							( [ value, label ] ) => (
								<option value={ value } key={ value }>
									{ label }
								</option>
							)
						) }
					</select>
					<input
						type="search"
						aria-label={ searchLabel }
						placeholder={ searchLabel }
						value={ search }
						onChange={ ( event ) => {
							setPage( 0 );
							setSearch( event.target.value );
						} }
					/>
					<Button
						variant="primary"
						disabled={ ! results.length || loading || failed }
						onClick={ () => download( results ) }
					>
						{ __( 'Export CSV', 'wptypia-ab-test-block' ) }
					</Button>
				</div>
				{ failed && (
					<Notice isDismissible={ false } status="error">
						{ __(
							'WordPress returned an invalid report. Refresh the page and try again.',
							'wptypia-ab-test-block'
						) }
						<Button
							variant="link"
							onClick={ () => {
								setPage( 0 );
								retry( attempt + 1 );
							} }
						>
							{ __( 'Refresh results', 'wptypia-ab-test-block' ) }
						</Button>
					</Notice>
				) }
				<div role="status">
					{ loading ? (
						<Spinner />
					) : (
						! failed &&
						( results.length
							? title +
							  ' · ' +
							  results.length.toLocaleString( locale )
							: __(
									'No experiments found.',
									'wptypia-ab-test-block'
							  ) )
					) }
				</div>
				{ results.slice( offset, offset + pageSize ).map( ( run ) => (
					<section
						className="abtb-run"
						key={ run.postId + ':' + run.blockInstanceId }
					>
						<div className="abtb-heading">
							<h2>
								{ run.experimentLabel === 'Experiment'
									? __(
											'Experiment',
											'wptypia-ab-test-block'
									  )
									: run.experimentLabel }
							</h2>
							<strong
								className={ 'abtb-status is-' + run.status }
							>
								{ statuses[ run.status ] }
							</strong>
							{ run.status === 'archived' && (
								<RestoreExperiment
									run={ run }
									close={ close }
								/>
							) }
							{ run.winner && (
								<strong>
									{ __( 'Winner', 'wptypia-ab-test-block' ) }{ ' ' }
									{ run.winner.toUpperCase() }
								</strong>
							) }
							{ run.editUrl && (
								<a
									target="_blank"
									rel="noopener noreferrer"
									href={ run.editUrl }
								>
									{ run.title || '#' + run.postId } ↗
								</a>
							) }
						</div>
						<p>
							<bdi>{ run.experimentId }</bdi> ·{ ' ' }
							<bdi>{ run.blockInstanceId }</bdi>
							{ run.goalKey && (
								<>
									{ ' ' }
									·{ ' ' }
									{ __(
										'Conversion goal',
										'wptypia-ab-test-block'
									) }{ ' ' }
									<bdi>{ run.goalKey }</bdi> ·{ ' ' }
									{ __(
										'Winner metric',
										'wptypia-ab-test-block'
									) }{ ' ' }
									{ run.metric === 'conversion'
										? __(
												'Conversion rate',
												'wptypia-ab-test-block'
										  )
										: __( 'CTR', 'wptypia-ab-test-block' ) }
								</>
							) }
							{ ( run.startUTC || run.endUTC ) && (
								<>
									{ ' ' }
									·{ ' ' }
									<bdi>
										{ run.startUTC.replace( 'T', ' ' ) ||
											'…' }{ ' ' }
										→{ ' ' }
										{ run.endUTC.replace( 'T', ' ' ) ||
											'…' }{ ' ' }
										UTC
									</bdi>
								</>
							) }
							{ !! run.archivedAt && (
								<>
									{ ' ' }
									·{ ' ' }
									{ new Date(
										run.archivedAt * 1000
									).toLocaleDateString( locale ) }
								</>
							) }
						</p>
						{ audienceLabel( run ) && (
							<p>
								{ __( 'Audience', 'wptypia-ab-test-block' ) } ·{ ' ' }
								<bdi>{ audienceLabel( run ) }</bdi>
							</p>
						) }
						<div
							className="abtb-scroll"
							role="region"
							aria-label={ run.experimentLabel }
							tabIndex={ 0 }
						>
							<table>
								<caption>
									{ __(
										'All time',
										'wptypia-ab-test-block'
									) }
								</caption>
								<thead>
									<tr>
										{ [
											__(
												'Variant',
												'wptypia-ab-test-block'
											),
											__(
												'Impressions',
												'wptypia-ab-test-block'
											),
											__(
												'Clicks',
												'wptypia-ab-test-block'
											),
											__(
												'CTR',
												'wptypia-ab-test-block'
											),
											__(
												'Conversions',
												'wptypia-ab-test-block'
											),
											__(
												'Conversion rate',
												'wptypia-ab-test-block'
											),
										].map( ( label ) => (
											<th key={ label } scope="col">
												{ label }
											</th>
										) ) }
									</tr>
								</thead>
								<tbody>
									{ run.variants.map( ( item ) => (
										<tr key={ item.variant }>
											<th scope="row">
												{ item.variant.toUpperCase() }
											</th>
											<td>
												{ item.impressions.toLocaleString(
													locale
												) }
											</td>
											<td>
												{ item.clicks.toLocaleString(
													locale
												) }
											</td>
											<td>
												{ formatCtrPercentage(
													reportRate(
														item.clicks,
														item.impressions
													)
												) }
											</td>
											<td>
												{ run.goalKey
													? item.conversions.toLocaleString(
															locale
													  )
													: '—' }
											</td>
											<td>
												{ run.goalKey
													? formatCtrPercentage(
															reportRate(
																item.conversions,
																item.impressions
															)
													  )
													: '—' }
											</td>
										</tr>
									) ) }
								</tbody>
							</table>
						</div>
						<SalesTable
							productId={ run.productId }
							sales={ run.sales }
							variants={ run.variants }
						/>
					</section>
				) ) }
				{ page > 0 && (
					<Button
						variant="secondary"
						onClick={ () => setPage( page - 1 ) }
					>
						{ __( 'Previous', 'wptypia-ab-test-block' ) }
					</Button>
				) }
				{ offset + pageSize < results.length && (
					<Button
						variant="secondary"
						onClick={ () => setPage( page + 1 ) }
					>
						{ __( 'Next', 'wptypia-ab-test-block' ) }
					</Button>
				) }
			</div>
		</Modal>
	);
}
