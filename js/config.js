window.DEMO_CONFIG = {
  databasePath: "database/payment.sqlite",
  wasmDirectory: "vendor/sql.js/",
  qrImagePath: "assets/demo-qr.png",
  countdownSeconds: 60,
  primaryColor: "#60249A",
  demoOrderCode: "DEMO-ORDER-001",
  paytmMerchantCategoryCode: "7399",
  paymentAmountLabel: "Demo amount",
  buttonLabels: {
    copy: "Copy",
    copied: "Copied!",
    submit: "Submit"
  },
  instructionText: "Tip: In a real payment, your UTR can be found in your wallet’s transaction details. This demo does not collect or verify real references.",
  popupInstructionText: "If the demo session ends, you can still enter a sample reference below. No payment is made or verified."
};
