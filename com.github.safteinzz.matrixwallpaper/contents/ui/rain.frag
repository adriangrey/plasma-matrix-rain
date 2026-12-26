#version 440

// Compiled to rain.frag.qsb, which is what main.qml loads: `qsb --qt6 -o rain.frag.qsb rain.frag`.

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    // logical pixels
    vec2 size;
    float fontSize;
    // whole rows a drop falls through before it wraps to the top
    float rows;
    // counts timer steps, and wraps at `SPEED_STEPS * rows` so it stays exact in a float
    float tick;
    // counts wraps of `tick`, so glyphs differ from one wrap to the next
    float epoch;
    // share of its brightness a glyph loses per tick
    float fade;
    // chance per tick that a drop writes a white glyph
    float glitch;
    float jitter;
    float glyphCount;
    // chance per tick that a column starts a fast line
    float fast;
    // chance per tick that a drop stops where it is and fades out
    float vanish;
    // columns and rows of the glyph atlas
    vec2 atlasGrid;
    // share of an atlas cell the glyph's own font size takes
    float atlasFill;
    vec4 c0;
    vec4 c1;
    vec4 c2;
    vec4 c3;
    vec4 c4;
    vec4 c5;
};

layout(binding = 1) uniform sampler2D atlas;

// Speeds are whole multiples of 1/SPEED_STEPS rows per tick, so every drop is back where it
// started after `SPEED_STEPS * rows` ticks and `tick` can wrap there unseen.
const float SPEED_STEPS = 128.0;

// A fast line starts and ends inside one window of FAST_TICKS ticks. `tick` wraps at a multiple
// of it, so the windows of one wrap line up with those of the next.
const float FAST_TICKS = 128.0;

float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec3 palette(float i) {
    float k = mod(i, 6.0);
    if (k < 0.5) return c0.rgb;
    if (k < 1.5) return c1.rgb;
    if (k < 2.5) return c2.rgb;
    if (k < 3.5) return c3.rgb;
    if (k < 4.5) return c4.rgb;
    return c5.rgb;
}

// What the drop of column `col` adds at pixel `p`. `layer` 0 is the base columns, and 1 the
// extra ones that sit half a column to the right and exist for 60% of the columns.
vec3 drop(float layer, float col, vec2 p) {
    vec2 seed = vec2(col, layer * 31.0 + 7.0);
    float exists = (layer < 0.5 || hash(seed + vec2(1.7, 9.2)) < 0.6) ? 1.0 : 0.0;

    float nudge = hash(seed + vec2(3.1, 4.1));
    float left = col * fontSize + (layer < 0.5 ? (nudge * 0.4 - 0.2) : (0.5 + nudge * 0.3 - 0.15)) * fontSize;
    vec2 cell;
    cell.x = p.x - left;
    float inside = (cell.x >= 0.0 && cell.x < fontSize) ? 1.0 : 0.0;

    // 0.4 to 1.2 rows per tick, and `jitter` adds up to half a row on average
    float speedSteps = floor(52.0 + hash(seed + vec2(5.9, 2.6)) * 104.0) + floor(jitter * 64.0);
    float speed = speedSteps / SPEED_STEPS;
    float period = SPEED_STEPS * rows;
    // a slow sway that repeats with `period`, never steep enough to move the head back up
    float sway = jitter * 3.0 * sin(6.2831853 * max(1.0, floor(period * 0.016)) * tick / period
                                    + hash(seed + vec2(8.3, 0.5)) * 6.2831853);
    float start = floor(hash(seed + vec2(2.3, 6.5)) * rows * SPEED_STEPS) / SPEED_STEPS;
    float head = start + speedSteps * tick / SPEED_STEPS + sway;
    float headRow = floor(head);

    // each drop has its own row grid, so glyphs do not line up across the screen
    float y = p.y / fontSize + hash(seed + vec2(7.7, 3.3));
    float row = floor(y);
    cell.y = fract(y) * fontSize;

    // rows the head is past this one, 0 on the head itself
    float behind = mod(headRow - row, rows);
    float ticksSinceHead = behind < 0.5 ? 0.0 : (head - headRow + behind - 1.0) / speed;
    // the 8-bit canvas this replaces never faded below this, which left a faint haze
    float haze = 0.5 / (fade * 255.0);
    float brightness = max(pow(1.0 - fade, ticksSinceHead), haze);

    // `stamp` numbers the time the head wrote this row, so its glyph holds while it fades
    float stamp = headRow - behind;
    // the fall that wrote this row, and the row's place in that fall
    float fall = floor(stamp / rows);
    float rowInFall = stamp - fall * rows;
    // one fall straddles the wrap of `tick`: both of its halves get the numbers of one epoch
    float stampEpoch = epoch;
    if (stamp < 0.0) {
        stamp += speedSteps * rows;
        stampEpoch -= 1.0;
    } else if (stamp >= speedSteps * rows) {
        stamp -= speedSteps * rows;
        stampEpoch += 1.0;
    }
    vec2 fallSeed = vec2(col * 2.0 + layer + stampEpoch * 0.53, floor(stamp / rows) + 0.25);
    // a line that stops `stopRow` rows into its fall never writes the rows below, and what it
    // wrote above fades as any trail does. `vanish` per tick makes the wait for a stop this long.
    float stopRow = vanish > 0.0 ? log(max(hash(fallSeed), 0.000001)) / log(1.0 - vanish) * speed : rows;
    // a stop in the bottom quarter would go unseen, so those lines fall through
    float unwritten = (stopRow < 0.75 * rows && rowInFall > stopRow) ? 1.0 : 0.0;
    brightness = mix(brightness, haze, unwritten);
    vec2 stampSeed = vec2(col * 2.0 + layer + stampEpoch * 0.37, stamp);
    // the head gets a new glyph every tick
    vec2 glyphSeed = stampSeed + vec2(0.0, behind < 0.5 ? tick * 1.3 : 0.0);

    float glyph = floor(hash(glyphSeed) * glyphCount);
    float glyphSize = fontSize + floor(hash(glyphSeed + vec2(4.4, 1.1)) * 5.0) - 2.0;
    // `glitch` is the chance per tick, and the head spends `1 / speed` ticks on a row
    vec3 color = hash(stampSeed + vec2(9.1, 6.7)) < glitch / speed ? vec3(1.0) : palette(col * 2.0 + layer);

    // atlas cells are `fontSize / atlasFill` wide, with the glyph centred in them
    vec2 inCell = (cell - 0.5 * fontSize) * atlasFill / glyphSize + 0.5;
    vec2 atlasCell = vec2(mod(glyph, atlasGrid.x), floor(glyph / atlasGrid.x));
    float ink = texture(atlas, (atlasCell + clamp(inCell, 0.0, 1.0)) / atlasGrid).a;

    return color * (ink * brightness * exists * inside);
}

// What a fast line adds at pixel `p`: a second drop in the column, two and a half times as fast
// as the column's own. Each column cuts time into windows of FAST_TICKS ticks, shifted by an
// offset of its own, and a window has a fast line as often as `fast` per tick adds up to.
vec3 fastLine(float col, vec2 p) {
    float shifted = tick + floor(hash(vec2(col, 3.0)) * FAST_TICKS);
    float window = floor(shifted / FAST_TICKS);
    float sinceStart = shifted - window * FAST_TICKS;
    // the window that the wrap of `tick` cuts in two gets the numbers of one epoch
    float windowEpoch = epoch;
    if (window >= SPEED_STEPS * rows / FAST_TICKS) {
        window = 0.0;
        windowEpoch += 1.0;
    }
    float windowId = window + windowEpoch * 131.0;
    float chosen = hash(vec2(col, windowId + 0.5)) < 1.0 - pow(1.0 - fast, FAST_TICKS) ? 1.0 : 0.0;

    // the speed `drop` gives the base drop of this column
    float ownSteps = floor(52.0 + hash(vec2(col, 7.0) + vec2(5.9, 2.6)) * 104.0) + floor(jitter * 64.0);
    float speed = 2.5 * ownSteps / SPEED_STEPS;
    float head = sinceStart * speed;
    float row = floor(p.y / fontSize);
    float reached = head >= row ? 1.0 : 0.0;
    float ticksSinceHead = max(0.0, head - row - 1.0) / speed;
    // gone by the end of the window, however slow `fade` is
    float ending = clamp((FAST_TICKS - sinceStart) / 8.0, 0.0, 1.0);
    float brightness = pow(1.0 - fade, ticksSinceHead) * ending * reached * chosen;

    float glyph = floor(hash(vec2(col + windowId * 0.71, row + 0.5)) * glyphCount);
    vec2 cell = vec2(p.x - col * fontSize, fract(p.y / fontSize) * fontSize);
    vec2 inCell = (cell - 0.5 * fontSize) * atlasFill / fontSize + 0.5;
    vec2 atlasCell = vec2(mod(glyph, atlasGrid.x), floor(glyph / atlasGrid.x));
    float ink = texture(atlas, (atlasCell + clamp(inCell, 0.0, 1.0)) / atlasGrid).a;

    return palette(col * 2.0) * (ink * brightness);
}

void main() {
    vec2 p = qt_TexCoord0 * size;
    float col = floor(p.x / fontSize);

    // a base column is nudged up to 0.2 columns sideways, so a pixel can sit in three of them
    vec3 rgb = drop(0.0, col - 1.0, p);
    rgb = max(rgb, drop(0.0, col, p));
    rgb = max(rgb, drop(0.0, col + 1.0, p));
    rgb = max(rgb, drop(1.0, col - 1.0, p));
    rgb = max(rgb, drop(1.0, col, p));
    rgb = max(rgb, fastLine(col, p));

    // near-black Matrix background (#050805) under the rain
    vec3 bg = vec3(5.0, 8.0, 5.0) / 255.0;
    fragColor = vec4(bg + rgb, 1.0) * qt_Opacity;
}
