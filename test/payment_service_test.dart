import 'package:cloud_functions/cloud_functions.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:onepoint_lesson/services/payment_service.dart';

void main() {
  test(
      'checkout isolates test and live keys and uses the prepared HTTPS origin',
      () {
    final service = PaymentService(firestore: FakeFirebaseFirestore());
    final payment = <String, dynamic>{
      'paymentId': 'payment',
      'providerOrderId': 'order',
      'amount': 10000,
      'customerKey': 'customer',
      'checkoutBaseUrl': 'https://example.test',
      'mode': 'live',
      'clientKey': 'live_ck_example'
    };
    expect(service.checkoutUrl(payment, mobile: true).queryParameters['mode'],
        'live');
    expect(service.checkoutUrl(payment, mobile: true).host, 'example.test');
    expect(
        () => service.checkoutUrl({...payment, 'clientKey': 'test_ck_example'},
            mobile: false),
        throwsStateError);
    expect(
        () => service.checkoutUrl({...payment, 'mode': 'test'}, mobile: false),
        throwsStateError);
    expect(
        () => service.checkoutUrl(
            {...payment, 'checkoutBaseUrl': 'http://example.test'},
            mobile: false),
        throwsStateError);
  });
  test(
      'missing payment backend is explained instead of shown as a generic error',
      () {
    expect(
      paymentError(FirebaseFunctionsException(
        code: 'internal',
        message: 'internal',
      )),
      contains('고객지원'),
    );
    expect(
      paymentError(FirebaseFunctionsException(
        code: 'not-found',
        message: '요청을 처리하지 못했습니다.',
      )),
      contains('결제 서비스가 준비 중'),
    );
  });

  test('payment feature stays disabled until an administrator enables it',
      () async {
    final firestore = FakeFirebaseFirestore();
    final service = PaymentService(firestore: firestore);

    expect(await service.isPaymentTestEnabled(), isFalse);
    await firestore.collection('app_config').doc('features').set({
      'paymentTestEnabled': true,
    });
    expect(await service.isPaymentTestEnabled(), isTrue);
  });
}
