import mongoose, { Types } from "mongoose";
import { randomUUID } from "node:crypto";
import { Organization } from "../../src/database/models/Organization.js";
import { OrganizationContract } from "../../src/database/models/OrganizationContract.js";
import { OrganizationSubscription } from "../../src/database/models/OrganizationSubscription.js";
import { SubscriptionInvoice } from "../../src/database/models/SubscriptionInvoice.js";
import { BillingEvent } from "../../src/database/models/BillingEvent.js";
import { SubscriptionMovement } from "../../src/database/models/SubscriptionMovement.js";
import { SalesLead } from "../../src/database/models/SalesLead.js";
import {
  recordPaidMovement,
  endSubscription,
} from "../../src/modules/billing/subscription-movement.service.js";

/** Disposable replica-set fixture: real ledger writers, retained signed-contract/provider proof. */
export async function revenueReviewFixture(
  leadId: string,
  actor: Types.ObjectId,
  cancel = true,
) {
  await Promise.all([
    OrganizationContract.init(),
    OrganizationSubscription.init(),
    SubscriptionInvoice.init(),
    BillingEvent.init(),
    SubscriptionMovement.init(),
  ]);
  const org = await Organization.create({
    name: "Revenue review fixture",
    slug: randomUUID(),
    status: "ACTIVE",
  });
  const contract = new Types.ObjectId(),
    sub = new Types.ObjectId(),
    invoice = new Types.ObjectId(),
    reference = randomUUID();
  const start = new Date("2026-06-01T00:00:00+03:00"),
    end = new Date("2099-01-01");
  await OrganizationContract.collection.insertOne({
    _id: contract,
    organizationId: org._id,
    generation: 1,
    status: "SIGNED",
  });
  await OrganizationSubscription.create({
    _id: sub,
    organizationId: org._id,
    planId: new Types.ObjectId(),
    provider: "PAYSTACK",
    status: "ACTIVE",
    currentPeriodStart: start,
    currentPeriodEnd: end,
    metadata: {
      commercialSnapshot: { monthlyMinor: 1000000, currency: "KES" },
    },
    createdBy: actor,
    updatedBy: actor,
  });
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await SubscriptionInvoice.create(
        [
          {
            _id: invoice,
            organizationId: org._id,
            subscriptionId: sub,
            contractId: contract,
            invoiceNumber: reference,
            periodStart: start,
            periodEnd: end,
            subtotal: 10000,
            total: 10000,
            totalMinor: 1000000,
            amountPaid: 10000,
            currency: "KES",
            status: "PAID",
            paidAt: start,
            dueDate: start,
            provider: "PAYSTACK",
            providerInvoiceId: reference,
            commercialSnapshot: { monthlyMinor: 1000000, currency: "KES" },
            createdBy: actor,
            updatedBy: actor,
          },
        ],
        { session },
      );
      await BillingEvent.create(
        [
          {
            organizationId: org._id,
            eventId: reference,
            provider: "PAYSTACK",
            externalReference: reference,
            type: "INVOICE_PAID",
            status: "PROCESSED",
          },
        ],
        { session },
      );
      await recordPaidMovement(invoice, start, end, session);
    });
  } finally {
    await session.endSession();
  }
  if (cancel)
    await endSubscription({
      subscriptionId: sub,
      kind: "CANCELLATION",
      sourceKind: "AUTHORIZED_CANCELLATION",
      reference: randomUUID(),
      at: new Date("2026-07-15T12:00:00Z"),
      actorUserId: actor,
    });
  await SalesLead.updateOne(
    { _id: leadId },
    { $set: { organizationId: org._id, identityState: "LINKED" } },
  );
  return { org: org._id, sub, invoice, contract };
}
