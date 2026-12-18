import { OrderStatus } from '@prisma/client';
import { CAMPUS_PICKUP_FOLLOWUP } from '../common/delivery/isb-campus';

export interface OrderMessage {
  title: string;
  body: string;
}

/**
 * What the buyer is told at each point in an order's life.
 *
 * Pure, and its own module rather than a private method on
 * `OrderNotificationsService`, for the same reason `vendor-discount.ts`
 * and `menu-lock.ts` are: this is the copy a customer actually reads, it
 * has rules, and rules that are not tested are rules that quietly stop
 * holding. `order-status-copy.spec.ts` pins the two below.
 *
 * **Rule 1 — `placed` and `confirmed` are different events, and must not
 * read the same.** They shared a branch until now, so both produced
 * "Order HK2114 confirmed / Your order is with the kitchen". The buyer
 * therefore got the identical message twice, seconds apart: once when
 * their payment cleared and again when the HomeKrafter actually accepted
 * the order. The second one is the one they are waiting for — it is the
 * moment a person on the other end agreed to make the thing — and it was
 * indistinguishable from the receipt. Worse, a HomeKrafter who had not
 * yet accepted anything had already had "confirmed" sent in their name.
 *
 * **Rule 2 — a line names food or craft only when it knows which.**
 * One pipeline has carried both since M20. "Cooked fresh" is wrong for a
 * pair of earrings and "the maker" reads oddly for a curry, so the caller
 * passes `kind` (2026-12-01, owner: food and gifts read differently); with
 * no `kind` the wording stays plain enough to be true of either. Every
 * variant rides the same WhatsApp template (`hk_order_notice`) — the
 * difference is copy, never a new template to get approved.
 */
export interface BuyerMessageContext {
  /** Hand-delivery onto the ISB campus — we carry it, no courier. */
  campus?: boolean;
  /** Where to collect it, once an operator has named one (`Order.pickupSpot`). */
  pickupSpot?: string | null;
  /** Every line is food (`food`), or craft/hampers (`craft`); unset for a mix or unknown. */
  kind?: 'food' | 'craft';
  /** A gift sent to somebody else — named in "on its way to"/"delivered to". */
  giftRecipientName?: string | null;
}

/** Who makes it, in the words that fit the order. */
function makerNoun(kind: BuyerMessageContext['kind']): string {
  return kind === 'food' ? 'home kitchen' : kind === 'craft' ? 'maker' : 'HomeKrafter';
}

export function buyerOrderMessage(
  status: OrderStatus,
  orderNumber: string,
  context: BuyerMessageContext = {},
): OrderMessage | null {
  /**
   * A campus order's "packed" is a different fact (2026-09-17, owner).
   *
   * The standard line is "it goes out for delivery next", which is a
   * courier promise — and for these there is no courier: we walk it onto
   * campus. Checkout promised a pickup spot at exactly this moment, so
   * this message either names it or says it is coming. It never invents
   * one: `pickupSpot` is NULL until a person types it.
   */
  const food = context.kind === 'food';
  const gift = context.kind === 'craft';
  const order = food ? 'Food order' : gift ? 'Gift order' : 'Order';
  const ready = food ? 'Cooked and packed. Your food is ready for delivery.' : gift ? 'Your gifts are packed.' : 'Your order is packed.';
  if (context.campus && status === 'packed') {
    return {
      title: `${order} ${orderNumber} is packed`,
      body: context.pickupSpot
        ? `${ready} We’re bringing it onto the ISB campus — collect it from ${context.pickupSpot}`
        : `${ready} We’re bringing it onto the ISB campus. ${CAMPUS_PICKUP_FOLLOWUP}`,
    };
  }

  const who = makerNoun(context.kind);
  const recipient = context.giftRecipientName?.trim();

  switch (status) {
    // A COD order sits here, and so does a card order while the payment
    // sheet is open. What the buyer needs to hear is that the order
    // reached us; saying "confirmed" before capture would be a promise
    // the payment might not keep.
    case 'pending_payment':
      return {
        title: `We’ve received ${order.toLowerCase()} ${orderNumber}`,
        body: 'We’ll let you know when it’s accepted.',
      };
    // Paid. Nobody has agreed to make it yet — that is the next message.
    case 'placed':
      return {
        title: `${order} ${orderNumber} is in`,
        body: food
          ? `Payment received. The ${who} will prepare your food once they accept the order.`
          : `Paid, and sent to the ${who}. They’ll accept it shortly and we’ll let you know.`,
      };
    // A person on the other end has said yes. This is the one the buyer
    // is actually waiting for.
    case 'confirmed':
      return {
        title: `${order} ${orderNumber} accepted`,
        body: food
          ? `The ${who} has accepted your order. They’ll cook it fresh if it’s prepared to order. We’ll message you when it’s packed.`
          : gift
            ? `The ${who} has accepted your gift order and will get the gifts ready. We’ll message you when they’re packed for shipping.`
            : `The ${who} has accepted your order. We’ll message you when it’s packed.`,
      };
    case 'packed':
      return {
        title: `${order} ${orderNumber} is packed`,
        body: `${ready} ${gift ? 'It ships next.' : 'It goes out for delivery next.'}`,
      };
    case 'shipped':
      return {
        title: `${order} ${orderNumber} is on the way`,
        body: recipient
          ? `Picked up and on its way to ${recipient}.`
          : gift ? 'Your gift parcel has shipped.' : food ? 'Your food is out for delivery.' : 'Your order is on its way.',
      };
    case 'delivered':
      return {
        title: `${order} ${orderNumber} delivered`,
        body: recipient
          ? `Delivered to ${recipient}. You can leave a review for the ${who} from your orders page.`
          : food
            ? `Enjoy! You can leave a review for the ${who} from your orders page.`
            : `You can leave a review for the ${who} from your orders page.`,
      };
    case 'cancelled':
      return {
        title: `${order} ${orderNumber} cancelled`,
        body: 'This order has been cancelled. Anything already paid goes back to your Homekrafted wallet.',
      };
    case 'returned':
      return {
        title: `Return for ${order.toLowerCase()} ${orderNumber} closed`,
        body: 'Your return has been processed. Check your wallet for the refund.',
      };
    default:
      return null;
  }
}

/**
 * What a HomeKrafter is told when **somebody else** moves their order — the
 * payment landing, a rider or courier, an admin override. Never sent for a
 * change the HomeKrafter made themselves. `cancelled` is not here: that
 * message is `notifyHomeKraftersOfCancellation`'s, which callers already use.
 */
export function makerOrderMessage(
  status: OrderStatus,
  orderNumber: string,
  byCoMaker = false,
  kind?: BuyerMessageContext['kind'],
): OrderMessage | null {
  const order = kind === 'food' ? 'Food order' : kind === 'craft' ? 'Gift order' : 'Order';
  const pack = kind === 'food' ? 'prepare and pack your food for delivery' : kind === 'craft' ? 'pack your gifts for shipping' : 'pack your items';
  // A shared order (M37): another HomeKrafter can only record their own prep steps.
  if (byCoMaker) {
    if (status === 'confirmed') {
      return { title: `${order} ${orderNumber} accepted by another HomeKrafter`, body: `Another HomeKrafter accepted their part. Accept yours and ${pack}.` };
    }
    if (status === 'packed') {
      return { title: `${order} ${orderNumber} marked packed by another HomeKrafter`, body: `They marked their part packed. Make sure to ${pack} too.` };
    }
    return null;
  }
  switch (status) {
    case 'placed':
      return { title: `${order} ${orderNumber} is paid`, body: `Payment received. Accept it in your orders, then ${pack}.` };
    case 'confirmed':
      return { title: `${order} ${orderNumber} marked accepted`, body: `Homekrafted accepted this order on your behalf. Please ${pack}.` };
    case 'packed':
      return { title: `${order} ${orderNumber} marked packed`, body: `Homekrafted marked this order packed.${kind === 'craft' ? ' Shipping is next.' : kind === 'food' ? ' Delivery is next.' : ''}` };
    case 'shipped':
      return { title: `${order} ${orderNumber} picked up`, body: kind === 'food' ? 'Your food is out for delivery.' : kind === 'craft' ? 'Your gift parcel has shipped.' : 'Your order is on its way to the customer.' };
    case 'delivered':
      return { title: `${order} ${orderNumber} delivered`, body: kind === 'food' ? 'The customer has received their food.' : kind === 'craft' ? 'The customer has received their gifts.' : 'The customer has received their order.' };
    case 'returned':
      return { title: `Return closed for ${order.toLowerCase()} ${orderNumber}`, body: 'The customer’s return on this order has been processed.' };
    default:
      return null;
  }
}
