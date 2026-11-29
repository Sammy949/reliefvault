import { VendorApp } from "@/components/mobile/vendor-app";
import { PhoneStage } from "@/components/mobile/phone-frame";

export default function VendorPage() {
  return (
    <PhoneStage
      title="Vendor app"
      lede="What a pharmacy sees at the counter. Scan or pick a recipient's pass, enter the amount, and the vault pays the vendor in one transaction."
      tips={[
        "Switch to the Corner Shop: it isn't an approved vendor, so the payment is rejected on-chain.",
        "Demo only: the recipient's key is held by this server and signs when you confirm.",
        "Cash out is mocked. Real value to a pharmacy depends on a local off-ramp.",
      ]}
      label="Vendor app, running live"
    >
      <VendorApp />
    </PhoneStage>
  );
}
