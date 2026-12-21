<?php
/**
 * Editor-only queries for live and archived experiments.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Walk only posts with block markup or archived runs, including pre-upgrade content. */
function ab_test_block_handle_dashboard( WP_REST_Request $request ) {
	global $wpdb;
	$params = $request->get_query_params();
	$cursor = isset( $params['before'] ) ? (int) $params['before'] : 0;
	$runs   = array();
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Keyset pagination, matching both post content and private archive metadata.
	$ids = $wpdb->get_col(
		$wpdb->prepare(
			'SELECT p.ID FROM %i p WHERE p.ID < %d
			AND p.post_status IN (\'publish\',\'draft\',\'future\',\'pending\',\'private\')
			AND p.post_type NOT IN (\'revision\',\'attachment\')
			AND (p.post_content LIKE %s OR EXISTS (SELECT 1 FROM %i m WHERE m.post_id = p.ID AND m.meta_key = %s))
			ORDER BY p.ID DESC LIMIT 50',
			$wpdb->posts, $cursor > 0 ? $cursor : PHP_INT_MAX, '%' . $wpdb->esc_like( '<!-- wp:abtest-block/test' ) . '%', $wpdb->postmeta, '_ab_test_block_history'
		)
	);
	if ( ! $ids ) {
		return rest_ensure_response( array( 'runs' => array(), 'before' => 0 ) );
	}
	$cursor = (int) end( $ids );
	$posts  = get_posts(
		array(
			'post__in'               => $ids,
			'post_type'              => get_post_types( array( 'show_ui' => true ) ),
			'post_status'            => array( 'publish', 'draft', 'future', 'pending', 'private' ),
			'orderby'                => 'post__in',
			'posts_per_page'         => count( $ids ),
			'update_post_term_cache' => false,
		)
	);
	foreach ( $posts as $post ) {
		$id = $post->ID;
		if ( ! current_user_can( 'edit_post', $id ) ) {
			continue;
		}
		$live    = ab_test_block_post_runs( $post );
		$archive = get_post_meta( $id, '_ab_test_block_history', true );
		// Restoring a revision reactivates an instance without duplicating its row.
		foreach ( $live + ( is_array( $archive ) ? $archive : array() ) as $instance => $config ) {
			$archived = isset( $config['archivedAt'] );
			$status   = $archived ? 'archived' : ( 'publish' === $post->post_status ? ab_test_block_run_status( $config ) : 'draft' );
			if ( ! $archived ) {
				$state            = ab_test_block_get_winner_state( $id, $instance, $config['variantCount'] );
				$config['winner'] = ab_test_block_saved_choice( $config, $state );
			}
			$config['postId'] = $id;
			$runs[] = array(
				'postId'          => $id,
				'title'           => wp_strip_all_tags( $post->post_title ),
				'editUrl'         => (string) get_edit_post_link( $id, 'raw' ),
				'status'          => $status,
				'archivedAt'      => $config['archivedAt'] ?? 0,
				'startUTC'        => $config['startUTC'] ?? '',
				'endUTC'          => $config['endUTC'] ?? '',
				'goalKey'         => $config['goalKey'],
				'experimentLabel' => $config['experimentLabel'],
				'experimentId'    => $config['experimentId'],
				'blockInstanceId' => $config['blockInstanceId'],
				'winner'          => (string) $config['winner'],
				'variants'        => ab_test_block_lifetime( $config ),
				'metric'          => $config['automaticMetric'] ?? 'ctr',
				'deviceTarget'    => $config['deviceTarget'] ?? 'all',
				'loginTarget'     => $config['loginTarget'] ?? 'all',
				'utmSource'       => $config['utmSource'] ?? '',
				'referrerHost'    => $config['referrerHost'] ?? '',
			) + ( function_exists( 'ab_test_block_sales_report' ) ? ab_test_block_sales_report( $config ) : array() );
		}
	}
	$response = rest_ensure_response( array( 'runs' => $runs, 'before' => 50 === count( $ids ) ? $cursor : 0 ) );
	$response->header( 'Cache-Control', 'no-store, private' );
	return $response;
}

/** Read lifetime counts once per post, regardless of the number of visible runs. */
function ab_test_block_lifetime( $config ) {
	global $wpdb;
	static $last_post = null;
	static $counts = array();
	if ( $last_post !== $config['postId'] ) {
		$last_post = $config['postId'];
		$counts    = array();
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Current counts for one indexed post, local reuse above.
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT block_instance_id, variant_key, event_type, SUM(event_count) AS total
				FROM %i WHERE post_id = %d GROUP BY block_instance_id, variant_key, event_type',
				ab_test_block_get_stats_table_name(), $last_post
			),
			ARRAY_A
		);
		foreach ( $rows as $row ) {
			$counts[ $row['block_instance_id'] ][ $row['variant_key'] ][ $row['event_type'] ] = (int) $row['total'];
		}
	}
	$results = array();
	foreach ( ab_test_block_variant_keys( $config['variantCount'] ) as $key ) {
		$data = $counts[ $config['blockInstanceId'] ][ $key ] ?? array();
		$views = $data['impression'] ?? 0;
		$clicks = $data['click'] ?? 0;
		$conversions = $data['conversion'] ?? 0;
		$results[] = array(
			'variant'     => $key,
			'impressions' => $views,
			'clicks'      => $clicks,
			'conversions' => $conversions,
		);
	}
	return $results;
}
