import { __ } from '@wordpress/i18n';
import type { ProductSales } from '../../api-types';
import { reportRate } from '../../lib/export';
import { editorLocale } from '../../lib/runtime-label';

export function SalesTable( {
	productId,
	sales,
	variants,
}: {
	productId?: number;
	sales?: ProductSales[];
	variants: { variant: string; impressions: number }[];
} ) {
	if ( ! productId || ! sales ) {
		return null;
	}
	const currencies = Array.from(
		new Set( sales.map( ( sale ) => sale.currency ) )
	);
	const locale = editorLocale();
	return (
		<div
			className="abtb-scroll"
			tabIndex={ 0 }
			role="region"
			aria-label={ __( 'Paid orders', 'wptypia-ab-test-block' ) }
		>
			<table>
				<caption>
					{ __( 'WooCommerce product ID', 'wptypia-ab-test-block' ) }{ ' ' }
					· { productId }
				</caption>
				<thead>
					<tr>
						<th scope="col">
							{ __( 'Variant', 'wptypia-ab-test-block' ) }
						</th>
						<th scope="col">
							{ __( 'Paid orders', 'wptypia-ab-test-block' ) }
						</th>
						<th scope="col">
							{ __( 'Purchase rate', 'wptypia-ab-test-block' ) }
						</th>
						<th scope="col">
							{ __(
								'Net product sales',
								'wptypia-ab-test-block'
							) }
						</th>
					</tr>
				</thead>
				<tbody>
					{ ( currencies.length ? currencies : [ '' ] ).flatMap(
						( currency ) =>
							variants.map( ( row ) => {
								const sale = sales.find(
									( item ) =>
										item.currency === currency &&
										item.variant === row.variant
								);
								const orders = sale?.orders ?? 0;
								const rate = reportRate(
									orders,
									row.impressions
								);
								return (
									<tr key={ currency + row.variant }>
										<th scope="row">
											{ row.variant.toUpperCase() }
										</th>
										<td>
											{ orders.toLocaleString( locale ) }
										</td>
										<td>
											{ rate === undefined
												? '—'
												: rate.toLocaleString( locale, {
														style: 'percent',
														maximumFractionDigits: 2,
												  } ) }
										</td>
										<td>
											<bdi>
												{ currency }{ ' ' }
												{ (
													sale?.revenue ?? 0
												).toLocaleString( locale, {
													maximumFractionDigits: 6,
												} ) }
											</bdi>
										</td>
									</tr>
								);
							} )
					) }
				</tbody>
			</table>
		</div>
	);
}
