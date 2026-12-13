(function () {
  "use strict";

  var idleFingerRotations = {
    ThumbProximalL: [0.0332062, -0.0452069, 0.1187241, 0.9913417],
    ThumbIntermediateL: [0.1328152, -0.0215363, -0.0576124, 0.9892306],
    ThumbDistalL: [0.0108768, 0.0172798, -0.008456, 0.9997558],
    IndexProximalL: [0.0022581, 0.00665, 0.0290833, 0.9995523],
    IndexIntermediateL: [0.0095678, -0.002282, 0.0864102, 0.9962111],
    IndexDistalL: [0.0008616, 0.001637, -0.0048013, 0.9999868],
    MiddleProximalL: [-0.0186594, -0.0014119, 0.0752411, 0.9969898],
    MiddleIntermediateL: [0.0176968, -0.0007024, 0.156087, 0.9875845],
    MiddleDistalL: [-0.0003171, -0.001764, -0.0241642, 0.9997064],
    RingProximalL: [-0.0348337, -0.0187695, 0.0939442, 0.9947908],
    RingIntermediateL: [0.0236844, -0.000429, 0.225203, 0.9740239],
    RingDistalL: [-0.0019196, -0.0077863, -0.082645, 0.9965468],
    LittleProximalL: [-0.0439519, -0.0265619, 0.100954, 0.9935648],
    LittleIntermediateL: [0.0144066, -0.0022385, 0.2259788, 0.9740231],
    LittleDistalL: [-0.0032288, -0.0134187, -0.1486962, 0.9887866],
    ThumbProximalR: [0.0332062, 0.0452069, -0.1187241, 0.9913417],
    ThumbIntermediateR: [0.1328151, 0.0215363, 0.0576124, 0.9892306],
    ThumbDistalR: [0.0108768, -0.0172798, 0.008456, 0.9997558],
    IndexProximalR: [0.002258, -0.0066499, -0.0290834, 0.9995523],
    IndexIntermediateR: [0.0095679, 0.002282, -0.0864103, 0.9962111],
    IndexDistalR: [0.0008615, -0.0016371, 0.0048012, 0.9999868],
    MiddleProximalR: [-0.0186594, 0.0014119, -0.0752411, 0.9969898],
    MiddleIntermediateR: [0.0176967, 0.0007025, -0.156087, 0.9875845],
    MiddleDistalR: [-0.0003171, 0.001764, 0.0241642, 0.9997064],
    RingProximalR: [-0.0348337, 0.0187695, -0.0939444, 0.9947908],
    RingIntermediateR: [0.0238172, 0.0021467, -0.2251821, 0.9740232],
    RingDistalR: [-0.0013772, 0.0066293, 0.0827767, 0.9965451],
    LittleProximalR: [-0.0439519, 0.026562, -0.100954, 0.9935648],
    LittleIntermediateR: [0.0144067, 0.0022385, -0.2259787, 0.9740231],
    LittleDistalR: [-0.0032289, 0.0134187, 0.1486962, 0.9887866]
  };

  window.createEkuHandPose = function (root, THREE) {
    var pose = [];
    root.traverse(function (bone) {
      if (!bone.isBone) return;
      var name = bone.name.replace(/[\s._]/g, "");
      if (!Object.prototype.hasOwnProperty.call(idleFingerRotations, name)) return;
      var rest = bone.quaternion.clone();
      var delta = new THREE.Quaternion().fromArray(idleFingerRotations[name]).normalize();
      pose.push({ bone: bone, rest: rest, relaxed: rest.clone().multiply(delta) });
    });
    return function (amount) {
      pose.forEach(function (joint) {
        joint.bone.quaternion.copy(joint.rest).slerp(joint.relaxed, amount);
      });
    };
  };
})();
