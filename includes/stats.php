<?php
/**
 * Database installation, daily event counters and summaries.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_get_stats_table_name() {
	global $wpdb;

	return $wpdb->prefix . 'abtest_block_stats';
}

function ab_test_block_maybe_install_storage() {
	global $wpdb;

	require_once ABSPATH . 'wp-admin/includes/upgrade.php';

	$table_name      = ab_test_block_get_stats_table_name();
	$charset_collate = $wpdb->get_charset_collate();
	$sql             = "CREATE TABLE {$table_name} (
		id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
		post_id bigint(20) unsigned NOT NULL,
		block_instance_id varchar(64) NOT NULL,
		experiment_id varchar(191) NOT NULL,
		variant_key char(1) NOT NULL,
		event_type varchar(32) NOT NULL,
		event_date date NOT NULL,
		event_count bigint(20) unsigned NOT NULL DEFAULT 0,
		created_at datetime NOT NULL,
		updated_at datetime NOT NULL,
		PRIMARY KEY  (id),
		UNIQUE KEY event_day (post_id, block_instance_id, variant_key, event_type, event_date),
		KEY experiment_id (experiment_id),
		KEY post_block (post_id, block_instance_id)
	) {$charset_collate};";

	dbDelta( $sql );

	if ( empty( $wpdb->last_error ) ) {
		update_option( 'ab_test_block_storage_version', AB_TEST_BLOCK_STORAGE_VERSION );
	}
}

function ab_test_block_ensure_storage_installed() {
	if ( AB_TEST_BLOCK_STORAGE_VERSION !== get_option( 'ab_test_block_storage_version', '' ) ) {
		ab_test_block_maybe_install_storage();
	}
}

/**
 * Keep a short-lived receipt in the same transaction as the increment. A
 * retry after a lost HTTP response sees the primary key and does no work.
 * Older clients without an ID still send their original single request.
 */
function ab_test_block_record_event( $payload ) {
	global $wpdb;
	if ( 'conversion' !== $payload['eventType'] || empty( $payload['conversionId'] ) ) {
		return ab_test_block_increment_events( $payload );
	}
	$table = $wpdb->prefix . 'abtest_block_receipts';
	if ( ! get_option( 'ab_test_block_receipts_version' ) ) {
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$collation = $wpdb->get_charset_collate();
		dbDelta( "CREATE TABLE {$table} (
			receipt char(32) NOT NULL,
			expires bigint(20) unsigned NOT NULL,
			PRIMARY KEY  (receipt),
			KEY expires (expires)
		) ENGINE=InnoDB {$collation};" );
		if ( $wpdb->last_error ) {
			return ab_test_block_write_error();
		}
		update_option( 'ab_test_block_receipts_version', '1' );
	}
	$receipt = wp_hash( implode( ':', array( $payload['postId'], $payload['blockInstanceId'], $payload['conversionId'] ) ) );
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Atomic receipts and bounded cleanup on conversion traffic.
	$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE expires < %d LIMIT 50', $table, time() ) );
	if ( false === $wpdb->query( 'START TRANSACTION' ) ) {
		return ab_test_block_write_error();
	}
	$inserted = $wpdb->query( $wpdb->prepare(
		'INSERT IGNORE INTO %i (receipt, expires) VALUES (%s, %d)', $table, $receipt, (int) explode( '.', $payload['publicWriteToken'] )[0]
	) );
	if ( ! $inserted ) {
		$wpdb->query( 'ROLLBACK' );
		return false === $inserted ? ab_test_block_write_error() : false;
	}
	$result = ab_test_block_increment_events( $payload );
	if ( is_wp_error( $result ) || false === $wpdb->query( 'COMMIT' ) ) {
		$wpdb->query( 'ROLLBACK' );
		return ab_test_block_write_error();
	}
	// phpcs:enable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
	return true;
}

function ab_test_block_write_error() {
	return new WP_Error( 'ab_test_block_event_failed', __( 'Failed to record the event.', 'wptypia-ab-test-block' ), array( 'status' => 500 ) );
}

/** Separate randomized exposures for each configured split, never sticky or winner traffic. */
function ab_test_block_split_key( $config ) {
	$keys = ab_test_block_variant_keys( $config['variantCount'] );
	return 'split_' . implode( '_', array_intersect_key( $config['weights'], array_flip( $keys ) ) );
}

function ab_test_block_increment_events( $payload ) {
	global $wpdb;
	$date      = gmdate( 'Y-m-d' );
	$timestamp = current_time( 'mysql', true );
	$events    = array( $payload['eventType'] );
	if ( in_array( $payload['eventType'], array( 'click', 'conversion' ), true ) && ! empty( $payload['includeImpression'] ) ) {
		array_unshift( $events, 'impression' );
	}
	if ( isset( $payload['splitKey'] ) ) {
		$events[] = $payload['splitKey'];
	}
	// One statement gives the optional early impression and sample the same date as the event.
	$values = array();
	foreach ( $events as $event ) {
		$values[] = $wpdb->prepare(
			'(%d, %s, %s, %s, %s, %s, %s, %s, 1)',
			$payload['postId'], $payload['blockInstanceId'], $payload['experimentId'],
			$payload['variant'], $date, $timestamp, $timestamp, $event
		);
	}
	$table = ab_test_block_get_stats_table_name();
	// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared -- All tuples and the table name are prepared separately above.
	$result = $wpdb->query(
		$wpdb->prepare( 'INSERT INTO %i (post_id, block_instance_id, experiment_id, variant_key, event_date, created_at, updated_at, event_type, event_count) VALUES ', $table ) .
		implode( ', ', $values ) . ' ON DUPLICATE KEY UPDATE event_count = event_count + 1, updated_at = VALUES(updated_at)'
	);
	// phpcs:enable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared
	return false === $result ? ab_test_block_write_error() : true;
}

function ab_test_block_normalize_stats_updated_at( $updated_at ) {
	if ( ! is_string( $updated_at ) || '' === $updated_at ) {
		return null;
	}

	$timestamp = strtotime( $updated_at . ' UTC' );

	return false === $timestamp ? null : (int) $timestamp;
}

function ab_test_block_get_instance_variant_aggregates( $post_id, $block_instance_id, $variant_count, $window_days, $split = '' ) {
	global $wpdb;

	$cutoff     = gmdate( 'Y-m-d', time() - DAY_IN_SECONDS * max( 0, ( (int) $window_days ) - 1 ) );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Runtime aggregates must read current DB truth.
	$rows       = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT
				variant_key,
				COUNT( DISTINCT CASE WHEN event_type = \'impression\' AND event_count > 0 THEN event_date END ) AS active_days,
				SUM( CASE WHEN event_type = \'impression\' THEN event_count ELSE 0 END ) AS impressions,
				SUM( CASE WHEN event_type = \'click\' THEN event_count ELSE 0 END ) AS clicks,
				SUM( CASE WHEN event_type = \'conversion\' THEN event_count ELSE 0 END ) AS conversions,
				SUM( CASE WHEN event_type = %s THEN event_count ELSE 0 END ) AS randomized
			FROM %i
			WHERE post_id = %d
				AND block_instance_id = %s
				AND event_date >= %s
			GROUP BY variant_key',
			$split, ab_test_block_get_stats_table_name(),
			(int) $post_id,
			(string) $block_instance_id,
			$cutoff
		),
		ARRAY_A
	);
	return ab_test_block_format_aggregates( $rows, $variant_count );
}

function ab_test_block_format_aggregates( $rows, $variant_count ) {
	$lookup     = array();

	foreach ( $rows as $row ) {
		$lookup[ $row['variant_key'] ] = array(
			'randomized'  => (int) ( $row['randomized'] ?? 0 ),
			'activeDays'  => max( 0, (int) ( $row['active_days'] ?? 0 ) ),
			'clicks'      => max( 0, (int) $row['clicks'] ),
			'conversions' => max( 0, (int) ( $row['conversions'] ?? 0 ) ),
			'impressions' => max( 0, (int) $row['impressions'] ),
		);
	}

	$aggregates = array();
	foreach ( ab_test_block_variant_keys( $variant_count ) as $variant_key ) {
		$impressions = isset( $lookup[ $variant_key ] ) ? $lookup[ $variant_key ]['impressions'] : 0;
		$clicks      = isset( $lookup[ $variant_key ] ) ? $lookup[ $variant_key ]['clicks'] : 0;

		$aggregates[] = array(
			'clicks'      => $clicks,
			'conversions' => $lookup[ $variant_key ]['conversions'] ?? 0,
			'randomized'  => $lookup[ $variant_key ]['randomized'] ?? 0,
			'ctr'         => $clicks > $impressions ? null : ( $impressions > 0 ? (float) ( $clicks / $impressions ) : 0 ),
			'activeDays'  => (int) ( $lookup[ $variant_key ]['activeDays'] ?? 0 ),
			'impressions' => $impressions,
			'variant'     => $variant_key,
		);
	}

	return $aggregates;
}

function ab_test_block_get_instance_stats_summary( $post_id, $block_instance_id, $window_days ) {
	global $wpdb;

	$cutoff     = gmdate( 'Y-m-d', time() - DAY_IN_SECONDS * max( 0, ( (int) $window_days ) - 1 ) );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Runtime summaries must read current DB truth.
	$row        = $wpdb->get_row(
		$wpdb->prepare(
			'SELECT MAX(updated_at) AS updated_at
			FROM %i
			WHERE post_id = %d
				AND block_instance_id = %s
				AND event_date >= %s',
			ab_test_block_get_stats_table_name(),
			(int) $post_id,
			(string) $block_instance_id,
			$cutoff
		),
		ARRAY_A
	);

	return array(
		'updatedAt' => ab_test_block_normalize_stats_updated_at( $row['updated_at'] ?? null ),
	);
}

function ab_test_block_get_experiment_variant_aggregates( $experiment_id, $variant_count, $window_days ) {
	global $wpdb;

	$cutoff     = gmdate( 'Y-m-d', time() - DAY_IN_SECONDS * max( 0, ( (int) $window_days ) - 1 ) );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Cross-post aggregates must read current DB truth.
	$rows       = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT
				variant_key,
				SUM( CASE WHEN event_type = \'impression\' THEN event_count ELSE 0 END ) AS impressions,
				SUM( CASE WHEN event_type = \'click\' THEN event_count ELSE 0 END ) AS clicks
			FROM %i
			WHERE experiment_id = %s
				AND event_date >= %s
			GROUP BY variant_key',
			ab_test_block_get_stats_table_name(),
			(string) $experiment_id,
			$cutoff
		),
		ARRAY_A
	);
	return ab_test_block_format_aggregates( $rows, $variant_count );
}

function ab_test_block_get_experiment_stats_summary( $experiment_id, $window_days ) {
	global $wpdb;

	$cutoff     = gmdate( 'Y-m-d', time() - DAY_IN_SECONDS * max( 0, ( (int) $window_days ) - 1 ) );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Cross-post summaries must read current DB truth.
	$row        = $wpdb->get_row(
		$wpdb->prepare(
			'SELECT
				COUNT(DISTINCT post_id) AS post_count,
				COUNT(DISTINCT CONCAT(post_id, \':\', block_instance_id)) AS block_instance_count,
				MAX(updated_at) AS updated_at
			FROM %i
			WHERE experiment_id = %s
				AND event_date >= %s',
			ab_test_block_get_stats_table_name(),
			(string) $experiment_id,
			$cutoff
		),
		ARRAY_A
	);

	$summary = array(
		'blockInstanceCount' => max( 0, (int) ( $row['block_instance_count'] ?? 0 ) ),
		'postCount'          => max( 0, (int) ( $row['post_count'] ?? 0 ) ),
		'updatedAt'          => ab_test_block_normalize_stats_updated_at( $row['updated_at'] ?? null ),
	);

	return $summary;
}

function ab_test_block_build_stats_scope_snapshot( $experiment_id, $variant_count, $aggregates, $summary, $extra = array() ) {
	$snapshot = array(
		'experimentId' => (string) $experiment_id,
		'variantCount' => (int) $variant_count,
		'variants'     => array_map(
			static function( $aggregate ) {
				$row = array(
					'clicks'      => (int) $aggregate['clicks'],
					'impressions' => (int) $aggregate['impressions'],
					'variantKey'  => (string) $aggregate['variant'],
				);
				if ( null !== $aggregate['ctr'] ) {
					$row['ctr'] = $aggregate['ctr'];
				}
				return $row;
			},
			$aggregates
		),
	);

	if ( isset( $extra['postId'] ) ) {
		$snapshot['postId'] = (int) $extra['postId'];
	}

	if ( isset( $extra['blockInstanceId'] ) ) {
		$snapshot['blockInstanceId'] = (string) $extra['blockInstanceId'];
	}

	if ( isset( $summary['postCount'] ) ) {
		$snapshot['postCount'] = (int) $summary['postCount'];
	}

	if ( isset( $summary['blockInstanceCount'] ) ) {
		$snapshot['blockInstanceCount'] = (int) $summary['blockInstanceCount'];
	}

	if ( ! empty( $summary['updatedAt'] ) ) {
		$snapshot['updatedAt'] = (int) $summary['updatedAt'];
	}

	return $snapshot;
}

function ab_test_block_get_stats_snapshot( $post_id, $block_instance_id, $experiment_id, $variant_count, $window_days, $instance_aggregates = null ) {
	$instance_aggregates = is_array( $instance_aggregates )
		? $instance_aggregates
		: ab_test_block_get_instance_variant_aggregates(
			(int) $post_id,
			(string) $block_instance_id,
			(int) $variant_count,
			(int) $window_days
		);
	$instance_summary   = ab_test_block_get_instance_stats_summary(
		(int) $post_id,
		(string) $block_instance_id,
		(int) $window_days
	);
	$experiment_aggregates = ab_test_block_get_experiment_variant_aggregates(
		(string) $experiment_id,
		(int) $variant_count,
		(int) $window_days
	);
	$experiment_summary = ab_test_block_get_experiment_stats_summary(
		(string) $experiment_id,
		(int) $window_days
	);

	return array(
		'experiment' => ab_test_block_build_stats_scope_snapshot(
			(string) $experiment_id,
			(int) $variant_count,
			$experiment_aggregates,
			$experiment_summary
		),
		'instance'   => ab_test_block_build_stats_scope_snapshot(
			(string) $experiment_id,
			(int) $variant_count,
			$instance_aggregates,
			$instance_summary,
			array(
				'blockInstanceId' => (string) $block_instance_id,
				'postId'          => (int) $post_id,
			)
		),
	);
}

function ab_test_block_get_variant_aggregates( $post_id, $block_instance_id, $variant_count, $window_days ) {
	return ab_test_block_get_instance_variant_aggregates( $post_id, $block_instance_id, $variant_count, $window_days );
}

/** Daily data and uncertainty estimates are available only to the post editor. */
function ab_test_block_editor_report( $config, $aggregates = null ) {
	global $wpdb;

	$post_id       = $config['postId'];
	$instance      = $config['blockInstanceId'];
	$count         = $config['variantCount'];
	$days          = $config['evaluationWindowDays'];
	$through       = gmdate( 'Y-m-d' );
	$first         = gmdate( 'Y-m-d', strtotime( $through . ' UTC' ) - ( $days - 1 ) * DAY_IN_SECONDS );
	$variant_keys  = ab_test_block_variant_keys( $count );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Live report, at most 365 days per variant.
	$rows = $wpdb->get_results(
		$wpdb->prepare(
			'SELECT event_date, variant_key,
				SUM(CASE WHEN event_type = %s THEN event_count ELSE 0 END) AS impressions,
				SUM(CASE WHEN event_type = %s THEN event_count ELSE 0 END) AS clicks,
				SUM(CASE WHEN event_type = %s THEN event_count ELSE 0 END) AS conversions,
				SUM(CASE WHEN event_type = %s THEN event_count ELSE 0 END) AS randomized
			 FROM %i WHERE post_id = %d AND block_instance_id = %s AND event_date BETWEEN %s AND %s
			 GROUP BY event_date, variant_key ORDER BY event_date, variant_key',
			'impression', 'click', 'conversion', ab_test_block_split_key( $config ), ab_test_block_get_stats_table_name(), $post_id, $instance, $first, $through
		),
		ARRAY_A
	);
	$daily  = array();
	$totals = array();
	foreach ( $rows as $row ) {
		$key = $row['variant_key'];
		if ( ! in_array( $key, $variant_keys, true ) ) {
			continue;
		}
		$views   = (int) $row['impressions'];
		$clicks  = (int) $row['clicks'];
		$daily[] = array(
			'date'        => $row['event_date'],
			'conversions' => (int) $row['conversions'],
			'variantKey'  => $key,
			'impressions' => $views,
			'clicks'      => $clicks,
		);
		if ( ! isset( $totals[ $key ] ) ) {
			$totals[ $key ] = array( 'variant_key' => $key, 'impressions' => 0, 'clicks' => 0, 'conversions' => 0, 'randomized' => 0, 'active_days' => 0 );
		}
		$totals[ $key ]['randomized'] += (int) $row['randomized'];
		$totals[ $key ]['impressions'] += $views;
		$totals[ $key ]['clicks']      += $clicks;
		$totals[ $key ]['conversions'] += (int) $row['conversions'];
		$totals[ $key ]['active_days'] += $views > 0 ? 1 : 0;
	}

	$aggregates = $aggregates ?? ab_test_block_format_aggregates( $totals, $count );
	$stats      = ab_test_block_get_stats_snapshot( $post_id, $instance, $config['experimentId'], $count, $days, $aggregates );
	$decision   = ab_test_block_evaluate_winner( $aggregates, $config );
	$field      = ab_test_block_success_field( $config );
	$report     = array(
		'metric'            => $config['automaticMetric'] ?? 'ctr',
		'through'           => $through,
		'allocation'        => ab_test_block_allocation( $aggregates, $config ),
		'daily'             => $daily,
		'minimumActiveDays' => $config['minimumActiveDays'],
		'reasonCode'        => $decision['reasonCode'],
		'intervals'         => array_map(
			static function ( $row ) use ( $count, $field ) {
				return ab_test_block_rate_interval( $row, $count, $field );
			},
			$aggregates
		),
	);
	if ( ! empty( $decision['winner'] ) ) {
		$report['candidate'] = $decision['winner'];
	}
	if ( ! empty( $config['goalKey'] ) ) {
		$report['goalKey'] = $config['goalKey'];
	}
	if ( function_exists( 'ab_test_block_sales_report' ) ) {
		$report += ab_test_block_sales_report( $config, $first );
	}
	$stats['report'] = $report;

	return $stats;
}
