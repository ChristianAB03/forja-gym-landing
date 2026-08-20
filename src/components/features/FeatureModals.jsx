import {
  VisitModal,
  TrialClassModal,
  EnrollModal,
  CoachModal,
  FreezeModal,
  ReferralModal,
} from "./BookingModals";
import { BmiModal } from "./BmiModal";
import { RoutineModal } from "./RoutineModal";
import { PortalModal } from "./PortalModal";
import { StoreModal, PaymentModal } from "./StoreModal";

/**
 * Todas las pantallas funcionales en un solo módulo, cargado de forma diferida:
 * no pesan en la carga inicial y se precargan en cuanto el navegador queda libre.
 */
export default function FeatureModals() {
  return (
    <>
      <VisitModal />
      <TrialClassModal />
      <EnrollModal />
      <CoachModal />
      <FreezeModal />
      <ReferralModal />
      <BmiModal />
      <RoutineModal />
      <PortalModal />
      <StoreModal />
      <PaymentModal />
    </>
  );
}
