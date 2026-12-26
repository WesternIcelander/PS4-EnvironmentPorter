#pragma once

// PC's MaterialPropertyBlockColorSetter can also send the colour's alpha to a float property (_sendAlphaToProperty,
// _alphaProperty): Coldplay's spheres and ribbons take their brightness (_EmissionGradientIntensity) from it. The PS4's
// class lacks both fields, so the converter appends the alpha property to the colour property, "<colour>|<alpha>",
// and this hook splits it again. Returns 0 if hooked.
int setters_install(void);
