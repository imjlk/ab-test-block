<?php
/**
 * Optional WooCommerce measurement for the product selected in an A/B block.
 * Orders remain in WooCommerce. Only an opaque reference and the attributed
 * line totals are needed to replace a prior result on a refund or retry.
 *
 * @package AbTestBlock
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function ab_test_block_store_setup() {
	if ( ! function_exists( 'wc_get_order' ) ) {
		return;
	}
	add_filter( 'block_editor_settings_all', 'ab_test_block_store_settings' );
	add_action( 'ab_test_block_exposed', 'ab_test_block_store_exposure', 10, 2 );
	add_action( 'woocommerce_checkout_order_processed', 'ab_test_block_store_checkout' );
	add_action( 'woocommerce_store_api_checkout_order_processed', 'ab_test_block_store_checkout' );
	add_action( 'woocommerce_order_status_changed', 'ab_test_block_store_sync' );
	add_action( 'woocommerce_order_refunded', 'ab_test_block_store_sync' );
	add_action( 'woocommerce_refund_deleted', 'ab_test_block_store_refund_deleted', 10, 2 );
}

function ab_test_block_store_settings( $settings ) {
	$settings['abTestBlockSales'] = current_user_can( 'view_woocommerce_reports' );
	return $settings;
}

/** Last qualifying exposure per product. Only the server can read the cookie. */
function ab_test_block_store_exposure( $config, $payload ) {
	if ( empty( $config['productId'] ) || headers_sent() ) {
		return;
	}
	$expiry = time() + HOUR_IN_SECONDS;
	$who    = array( $payload['postId'], $config['blockInstanceId'], $config['experimentId'], $payload['variant'], $expiry );
	$value  = implode( '.', $who );
	$value .= '.' . wp_hash( $config['productId'] . '.' . $value, 'nonce' );
	setcookie( 'abtb_product_' . $config['productId'], $value, array(
		'expires' => $expiry, 'path' => '/', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax',
	) );
}

function ab_test_block_store_create_table() {
	global $wpdb;
	if ( get_option( 'ab_test_block_sales_version' ) ) {
		return true;
	}
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$collation = $wpdb->get_charset_collate();
	dbDelta( "CREATE TABLE {$wpdb->prefix}abtest_block_sales (
		order_ref varchar(64) NOT NULL,
		product_id bigint(20) unsigned NOT NULL,
		post_id bigint(20) unsigned NOT NULL,
		instance varchar(64) NOT NULL,
		variant char(1) NOT NULL,
		paid_date date DEFAULT NULL,
		currency varchar(8) NOT NULL,
		revenue decimal(26,6) NOT NULL DEFAULT 0,
		PRIMARY KEY  (order_ref, product_id),
		KEY placement (post_id, instance, paid_date)
	) {$collation};" );
	if ( $wpdb->last_error ) {
		return false;
	}
	update_option( 'ab_test_block_sales_version', '1' );
	return true;
}

function ab_test_block_store_checkout( $order ) {
	global $wpdb;
	// Avoid fetching orders and line items on ordinary checkouts.
	// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Only test cookie names here. Verify the signed value below.
	if ( ! preg_grep( '/^abtb_product_[0-9]+$/D', array_keys( $_COOKIE ) ) || ! ab_test_block_is_tracking_enabled() ) {
		return;
	}
	$order = is_numeric( $order ) ? wc_get_order( $order ) : $order;
	if ( ! $order instanceof WC_Order || ! $order->get_id() ) {
		return;
	}
	$products = array();
	foreach ( $order->get_items() as $item ) {
		$products[] = $item->get_product_id();
		$products[] = $item->get_variation_id();
	}
	$attached = false;
	foreach ( array_unique( array_filter( $products ) ) as $product ) {
		$name = 'abtb_product_' . $product;
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Signed exposure cookie verified before lookup, no editor privileges.
		$value = isset( $_COOKIE[ $name ] ) ? sanitize_text_field( wp_unslash( $_COOKIE[ $name ] ) ) : '';
		$parts = explode( '.', $value );
		if ( 6 !== count( $parts ) ) {
			continue;
		}
		$signature = array_pop( $parts );
		list( $post_id, $instance, $experiment, $variant, $expiry ) = $parts;
		if ( (int) $expiry < time() || ! hash_equals( wp_hash( $product . '.' . implode( '.', $parts ), 'nonce' ), $signature ) ) {
			continue;
		}
		$config = ab_test_block_get_post_experiment_attributes( $post_id, $experiment, $instance );
		if ( ! $config || ! $config['trackImpressions'] || (int) $product !== $config['productId'] ||
			! is_post_publicly_viewable( (int) $post_id ) || 'running' !== ab_test_block_run_status( $config ) ||
			! ab_test_block_sanitize_variant_key( $variant, $config['variantCount'] ) || ! ab_test_block_store_create_table() ) {
			continue;
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Bind each order and product once, even on checkout retries.
		$insert = $wpdb->query(
			$wpdb->prepare(
				'INSERT IGNORE INTO %i (order_ref, product_id, post_id, instance, variant, currency) VALUES (%s, %d, %d, %s, %s, %s)',
				$wpdb->prefix . 'abtest_block_sales', wp_hash( 'abtb-order-' . $order->get_id() ), $product, $post_id, $instance, $variant, $order->get_currency()
			)
		);
		if ( false !== $insert ) {
			$attached = true;
			if ( ! headers_sent() ) {
				setcookie( $name, '', time() - HOUR_IN_SECONDS, '/', '', is_ssl(), true );
			}
		}
	}
	if ( $attached ) {
		ab_test_block_store_sync( $order->get_id() );
	}
}

function ab_test_block_store_refund_deleted( $refund_id, $order_id ) {
	ab_test_block_store_sync( $order_id );
}

/** Never accept order value or paid status from a browser. */
function ab_test_block_store_sync( $order_id ) {
	global $wpdb;
	if ( ! get_option( 'ab_test_block_sales_version' ) || ! ab_test_block_is_tracking_enabled() ) {
		return;
	}
	$table = $wpdb->prefix . 'abtest_block_sales';
	$ref   = wp_hash( 'abtb-order-' . $order_id );
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- One indexed lookup for a changed order.
	$products = $wpdb->get_col( $wpdb->prepare( 'SELECT product_id FROM %i WHERE order_ref = %s', $table, $ref ) );
	if ( ! $products ) {
		return;
	}
	$order = wc_get_order( $order_id );
	if ( ! $order instanceof WC_Order ) {
		return;
	}
	foreach ( $products as $product ) {
		$net = 0.0;
		if ( $order->is_paid() && $order->get_date_paid() ) {
			foreach ( $order->get_items() as $id => $item ) {
				if ( in_array( (int) $product, array( $item->get_product_id(), $item->get_variation_id() ), true ) ) {
					$net += max( 0, (float) $item->get_total() - (float) $order->get_total_refunded_for_item( $id ) );
				}
			}
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Replace net line value rather than incrementing counters.
		$wpdb->update(
			$table,
			array(
				'paid_date' => $net > 0 ? gmdate( 'Y-m-d', $order->get_date_paid()->getTimestamp() ) : null,
				'revenue'   => wc_format_decimal( $net, 6 ),
				'currency'  => $order->get_currency(),
			),
			array( 'order_ref' => $ref, 'product_id' => $product )
		);
	}
}

function ab_test_block_sales_report( $config, $first = '1970-01-01' ) {
	global $wpdb;
	if ( empty( $config['productId'] ) || ! current_user_can( 'view_woocommerce_reports' ) || ! function_exists( 'wc_get_order' ) ) {
		return array();
	}
	$result = array( 'productId' => $config['productId'], 'sales' => array() );
	if ( get_option( 'ab_test_block_sales_version' ) ) {
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Live private totals, never combine currencies.
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT variant, currency, COUNT(*) AS orders, SUM(revenue) AS revenue
				FROM %i WHERE post_id = %d AND instance = %s AND product_id = %d AND paid_date >= %s
				GROUP BY variant, currency ORDER BY variant, currency',
				$wpdb->prefix . 'abtest_block_sales', $config['postId'], $config['blockInstanceId'], $config['productId'], $first
			), ARRAY_A
		);
		foreach ( $rows as $row ) {
			$result['sales'][] = array(
				'variant' => $row['variant'], 'currency' => $row['currency'],
				'orders' => (int) $row['orders'], 'revenue' => (float) $row['revenue'],
			);
		}
	}
	return $result;
}
