<?php
/**
 * Disposable local WordPress / WooCommerce fixture, driven by playwright-growth.
 * Exercises real WooCommerce CRUD and hooks without a gateway or email.
 */
if ( ! defined( 'WP_CLI' ) || ! WP_CLI || ! in_array( wp_parse_url( home_url(), PHP_URL_HOST ), array( 'localhost', '127.0.0.1' ), true ) ) {
	throw new RuntimeException( 'An isolated local WP-CLI fixture is required.' );
}
add_filter( 'pre_wp_mail', '__return_true' );
wp_set_current_user( 1 );
if ( 'product' === $args[0] ) {
	$product = new WC_Product_Simple();
	$product->set_name( 'A/B test order fixture' );
	$product->set_regular_price( '40' );
	$product->set_price( '40' );
	$product->set_virtual( true );
	$product->set_status( 'publish' );
	echo (int) $product->save();
	return;
}

list( $product_id, $post_id, $cookie ) = $args;
$product = wc_get_product( $product_id );
$config = ab_test_block_get_post_experiment_attributes( $post_id, 'cohort_test', 'cohortcache' );
if ( ! $config || ! $product || $config['productId'] !== (int) $product_id || 'A/B test order fixture' !== $product->get_name() ) {
	throw new RuntimeException( 'Unexpected test fixture.' );
}
$config['postId'] = (int) $post_id;
$name = 'abtb_product_' . $product_id;
$check = static function ( $expected ) use ( $config ) {
	$report = ab_test_block_sales_report( $config );
	$actual = array();
	foreach ( $report['sales'] as $row ) {
		$actual[ $row['variant'] . $row['currency'] ] = array( $row['orders'], $row['revenue'] );
	}
	if ( $actual !== $expected ) {
		throw new RuntimeException( 'Unexpected product sales ' . wp_json_encode( $actual ) . ' expected ' . wp_json_encode( $expected ) );
	}
};
$create = static function ( $currency ) use ( $product ) {
	$order = wc_create_order();
	$order->set_currency( $currency );
	$item = $order->add_product( $product, 1 );
	$fee = new WC_Order_Item_Fee();
	$fee->set_name( 'Unrelated charge' );
	$fee->set_amount( 5 );
	$fee->set_total( 5 );
	$order->add_item( $fee );
	$order->calculate_totals( false );
	$order->save();
	return array( $order, $item );
};
list( $order, $item ) = $create( 'USD' );
$_COOKIE[ $name ] = $cookie . 'x';
do_action( 'woocommerce_store_api_checkout_order_processed', $order );
$order->update_status( 'processing' );
$check( array() );
$_COOKIE[ $name ] = $cookie;
add_filter( 'ab_test_block_tracking_enabled', '__return_false' );
do_action( 'woocommerce_store_api_checkout_order_processed', $order );
remove_filter( 'ab_test_block_tracking_enabled', '__return_false' );
$check( array() );
do_action( 'woocommerce_store_api_checkout_order_processed', $order );
do_action( 'woocommerce_store_api_checkout_order_processed', $order );
$order->update_status( 'completed' );
$check( array( 'bUSD' => array( 1, 40.0 ) ) );
$refund = wc_create_refund( array(
	'order_id' => $order->get_id(), 'amount' => 10,
	'line_items' => array( $item => array( 'qty' => 0, 'refund_total' => 10, 'refund_tax' => array() ) ),
	'refund_payment' => false, 'restock_items' => false,
) );
if ( is_wp_error( $refund ) ) {
	throw new RuntimeException( $refund->get_error_message() );
}
$usd = array( 'bUSD' => array( 1, 30.0 ) );
$check( $usd );
list( $other ) = $create( 'EUR' );
$_COOKIE[ $name ] = $cookie;
do_action( 'woocommerce_checkout_order_processed', $other->get_id(), array(), $other );
$check( $usd );
$other->update_status( 'processing' );
$check( array( 'bEUR' => array( 1, 40.0 ) ) + $usd );
$other->update_status( 'cancelled' );
$check( $usd );
$other->update_status( 'processing' );
$check( array( 'bEUR' => array( 1, 40.0 ) ) + $usd );
$other->update_status( 'refunded' );
$check( $usd );
global $wpdb;
$stored = $wpdb->get_row( $wpdb->prepare(
	'SELECT * FROM %i WHERE product_id = %d AND currency = %s', $wpdb->prefix . 'abtest_block_sales', $product_id, 'USD'
), ARRAY_A );
if ( ! $stored || (string) $order->get_id() === $stored['order_ref'] || 8 !== count( $stored ) ) {
	throw new RuntimeException( 'Expected only an opaque order reference and product attribution data.' );
}
$dashboard = ab_test_block_handle_dashboard( new WP_REST_Request( 'GET', '/abtest-block/v1/experiments' ) )->get_data();
$matching = array_values( array_filter( $dashboard['runs'], static function( $run ) use ( $post_id ) {
	return $run['postId'] === (int) $post_id && 'cohortcache' === $run['blockInstanceId'];
} ) );
if ( 1 !== count( $matching ) || $matching[0]['sales'] !== ab_test_block_sales_report( $config )['sales'] ) {
	throw new RuntimeException( 'Expected the same currency totals in dashboard and report.' );
}
add_filter( 'user_has_cap', 'abtb_deny_report_access' );
function abtb_deny_report_access( $capabilities ) {
	$capabilities['view_woocommerce_reports'] = false;
	return $capabilities;
}
if ( ! current_user_can( 'edit_post', $post_id ) || ab_test_block_sales_report( $config ) ) {
	throw new RuntimeException( 'Post editors without store report access must not receive sales.' );
}
remove_filter( 'user_has_cap', 'abtb_deny_report_access' );
wp_set_current_user( 0 );
if ( ab_test_block_sales_report( $config ) ) {
	throw new RuntimeException( 'Sales are private.' );
}
echo "WooCommerce checkout hooks, disabled tracking, duplicate, paid, fee exclusion, partial and full refunds, currency, cancellation, dashboard and permissions passed.\n";
