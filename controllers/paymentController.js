const Razorpay = require('razorpay');
const crypto = require('crypto');
const Order = require('../models/Order');

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET
});

// Create Razorpay order
exports.createOrder = async (req, res) => {
  try {
    const { amount, currency = 'INR' } = req.body;

    const options = {
      amount: amount * 100, // amount in smallest currency unit (paise)
      currency: currency,
      receipt: `order_${Date.now()}`,
      payment_capture: 1
    };

    const razorpayOrder = await razorpay.orders.create(options);

    res.json({
      success: true,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      key: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    console.error('Payment order creation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create payment order'
    });
  }
};

// Verify payment signature
exports.verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderDetails
    } = req.body;

    // Generate signature
    const sign = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSign = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(sign.toString())
      .digest('hex');

    // Verify signature
    if (razorpay_signature === expectedSign) {
      // Payment is verified, create order in database
      // Map items to match your original Order schema
      const mappedItems = orderDetails.items.map(item => ({
        book: item.book,
        quantity: item.quantity,
        priceAtPurchase: item.price, // Your original field name
        // Additional display fields
        title: item.title,
        author: item.author,
        price: item.price,
        image: item.image
      }));

      const order = new Order({
        user: req.user._id,
        items: mappedItems,
        totalAmount: orderDetails.total,
        paymentMethod: 'Razorpay',
        paymentStatus: 'Completed',
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        status: 'paid' // Using your original status value
      });

      await order.save();

      res.json({
        success: true,
        message: 'Payment verified successfully',
        orderId: order._id
      });
    } else {
      res.status(400).json({
        success: false,
        message: 'Payment verification failed'
      });
    }
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({
      success: false,
      message: 'Payment verification failed'
    });
  }
};

// Handle payment failure
exports.paymentFailed = async (req, res) => {
  try {
    const { error, orderDetails } = req.body;

    // Log failed payment
    console.error('Payment failed:', error);

    // Optionally save failed payment attempt
    const mappedItems = orderDetails.items.map(item => ({
      book: item.book,
      quantity: item.quantity,
      priceAtPurchase: item.price,
      title: item.title,
      author: item.author,
      price: item.price,
      image: item.image
    }));

    const order = new Order({
      user: req.user._id,
      items: mappedItems,
      totalAmount: orderDetails.total,
      paymentMethod: 'Razorpay',
      paymentStatus: 'Failed',
      status: 'cancelled', // Using your original status value
      failureReason: error.description
    });

    await order.save();

    res.json({
      success: true,
      message: 'Payment failure logged'
    });
  } catch (error) {
    console.error('Error logging payment failure:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to log payment failure'
    });
  }
};